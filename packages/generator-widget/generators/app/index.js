const Generator = require("yeoman-generator");
const { join } = require("path");

const { promptWidgetProperties, promptTestsInfo } = require("./lib/prompttexts.js");
const { getWidgetDetails, dirExists, isDirEmpty, findMprDir } = require("./lib/utils.js");
const text = require("./lib/text.js");

const widgetSrcFolder = "src/components/";

// Extends the prototype as install actions was removed from yeoman-generator
Generator.prototype = Object.assign(Generator.prototype, require("yeoman-generator/lib/actions/install"));

class MxGenerator extends Generator {
    constructor(args, opts) {
        super(args, opts);

        this.option("default", {
            type: Boolean,
            alias: "defaults",
            description: "Use default values for all prompts",
            default: false
        });
        this.option("name", { type: String, description: "Widget name" });
        this.option("description", { type: String, description: "Widget description" });
        this.option("organization", { type: String, description: "Organization name" });
        this.option("copyright", { type: String, description: "Copyright text" });
        this.option("license", { type: String, description: "License identifier" });
        this.option("version", { type: String, description: "Widget version" });
        this.option("author", { type: String, description: "Author name" });
        this.option("projectPath", { type: String, description: "Mendix project path" });
        this.option("programmingLanguage", { type: String, description: "Programming language" });
        this.option("programmingStyle", { type: String, description: "Component style" });
        this.option("platform", { type: String, description: "Target platform (web/native)" });
        this.option("boilerplate", { type: String, description: "Widget template type" });
        this.option("hasUnitTests", { type: Boolean, description: "Include unit tests" });
        this.option("hasE2eTests", { type: Boolean, description: "Include end-to-end tests (web only)" });

        /**
         * Test if a widget folder was passed by argument and try to create the new folder
         */
        const positionalArgs = args.filter((arg, idx) => {
            const prev = args[idx - 1];
            return !String(arg).startsWith("-") && !(prev && String(prev).startsWith("-"));
        });
        const nameParts = this.options.name ? [this.options.name] : positionalArgs;

        if (nameParts.length > 0) {
            const dir = nameParts.map(arg => arg.replace(/(^|\s)\S/g, l => l.toLowerCase())).join("-");
            const name = nameParts.map(arg => arg.replace(/(^|\s)\S/g, l => l.toUpperCase())).join("");
            if (dir) {
                this.dir = dir;
                this.widgetParamName = name;
            }
        }
    }

    async initializing() {
        const fullDestinationPath = this.dir ? join(this.destinationPath(), this.dir) : this.destinationPath();

        if ((await dirExists(fullDestinationPath)) && !(await isDirEmpty(fullDestinationPath))) {
            this.log(text.BANNER);
            throw new Error(text.DIR_NOT_EMPTY_ERROR);
        }
    }

    async prompting() {
        this.log(text.BANNER);

        const mprDir = await findMprDir(this.dir);
        const useDefaults = this.options.default || this.options.defaults;
        const getDefaultValue = prompt => (typeof prompt.default === "function" ? prompt.default() : prompt.default);
        const answerSources = {};
        const recordAnswer = (target, name, value, source) => {
            target[name] = value;
            answerSources[name] = { value, source };
        };

        const widgetPrompts = promptWidgetProperties(mprDir, this.widgetParamName);
        const widgetAnswers = {};
        const widgetPromptsToAsk = [];

        for (const prompt of widgetPrompts) {
            if (this.options[prompt.name] !== undefined) {
                recordAnswer(widgetAnswers, prompt.name, this.options[prompt.name], "provided");
            } else if (useDefaults) {
                recordAnswer(widgetAnswers, prompt.name, getDefaultValue(prompt), "default");
            } else {
                widgetPromptsToAsk.push(prompt);
            }
        }

        if (widgetPromptsToAsk.length > 0) {
            const answered = await this.prompt(widgetPromptsToAsk);
            for (const [name, value] of Object.entries(answered)) {
                recordAnswer(widgetAnswers, name, value, "provided");
            }
        }

        const testPrompts = promptTestsInfo(widgetAnswers);
        const testAnswers = {};
        const testPromptsToAsk = [];

        for (const prompt of testPrompts) {
            if (this.options[prompt.name] !== undefined) {
                recordAnswer(testAnswers, prompt.name, this.options[prompt.name], "provided");
            } else if (useDefaults) {
                recordAnswer(testAnswers, prompt.name, getDefaultValue(prompt), "default");
            } else {
                testPromptsToAsk.push(prompt);
            }
        }

        if (testPromptsToAsk.length > 0) {
            const answered = await this.prompt(testPromptsToAsk);
            for (const [name, value] of Object.entries(answered)) {
                recordAnswer(testAnswers, name, value, "provided");
            }
        }

        const combinedAnswers = Object.assign(widgetAnswers, testAnswers);

        this.log("\nSelected options:");
        const promptOrder = widgetPrompts.map(prompt => prompt.name).concat(testPrompts.map(prompt => prompt.name));
        for (const name of promptOrder) {
            if (answerSources[name]) {
                const tag = answerSources[name].source === "default" ? "(default)" : "(provided)";
                const value = typeof answerSources[name].value === "string" ? answerSources[name].value : JSON.stringify(answerSources[name].value);
                this.log(`- ${name}: ${value} ${tag}`);
            }
        }

        this.widget = getWidgetDetails(combinedAnswers);
    }

    writing() {
        if (this.dir) {
            this.destinationRoot(this.dir);
        }

        this._writePackage();
        this._writeWidgetXML();
        this._writeWidgetFiles();
        this._writeCompilerOptions();
        this._writeUtilityFiles();
        this._writeUnitTests();
        this._writeEndToEndTests();
    }

    install() {
        this.log(text.INSTALL_FINISH_MSG);
        this.npmInstall(undefined, { legacyPeerDeps: true });
    }

    async end() {
        if (
            !(await dirExists(this.destinationPath("node_modules"))) ||
            (await isDirEmpty(this.destinationPath("node_modules")))
        ) {
            this.log(text.END_NPM_NEED_INSTALL_MSG);
        } else {
            this.log(text.END_RUN_BUILD_MSG);
            this.spawnCommandSync("npm", ["run", "lint:fix"]); // eslint-disable-line no-sync
            this.spawnCommandSync("npm", ["run", "build"]); // eslint-disable-line no-sync
        }

        // Remove .yo-rc.json
        try {
            this.fs.delete(this.destinationPath(".yo-rc.json"));
        } catch (e) {
            console.error(e);
        }

        this.log(text.END_SUCCESS);
    }

    _writePackage() {
        this._copyTemplate(`packages/package_${this.widget.platform}.json.ejs`, "package.json");
    }

    _writeWidgetXML() {
        this._copyTemplate(
            `${this.widget.templateSourcePath}src/package.xml.ejs`,
            "src/package.xml",
            Object.assign(this.widget, { packagePathXml: this.widget.packagePath.replace(/\./g, "/") })
        );

        this._copyTemplate(
            `${this.widget.templateSourcePath}src/WidgetName.xml.ejs`,
            `src/${this.widget.name}.xml`,
            Object.assign(this.widget, {
                nameCamelCase: this.widget.name.replace(/([a-z0-9])([A-Z])/g, "$1 $2"),
                packagePathXml: this.widget.packagePath.replace(/\//g, ".")
            })
        );
    }

    _writeWidgetFiles() {
        const fileExtension = `${this.widget.fileExtension}x`;

        this._copyTemplate("commons/README.md.ejs", "README.md");

        const tempSampleSuffix = this.widget.isPlatformWeb ? "Sample" : "";

        // Copy main entrypoint
        this._copyTemplate(
            `${this.widget.templateSourcePath}src/WidgetName.${fileExtension}.ejs`,
            `src/${this.widget.name}.${fileExtension}`
        );

        // Copy editorConfig file
        this._copyTemplate(
            `${this.widget.templateSourcePath}src/WidgetName.editorConfig.${this.widget.fileExtension}.ejs`,
            `src/${this.widget.name}.editorConfig.${this.widget.fileExtension}`
        );

        // web & native
        if (this.widget.usesEmptyTemplate) {
            this._copyTemplate(
                `${this.widget.templateSourcePath}${widgetSrcFolder}HelloWorld${tempSampleSuffix}.${fileExtension}.ejs`,
                `${widgetSrcFolder}HelloWorld${tempSampleSuffix}.${fileExtension}`
            );
        } else {
            this._copyTemplate(
                `${this.widget.templateSourcePath}${widgetSrcFolder}Badge${tempSampleSuffix}.${fileExtension}.ejs`,
                `${widgetSrcFolder}Badge${tempSampleSuffix}.${fileExtension}`
            );
        }

        if (this.widget.isPlatformWeb) {
            this._copyTemplate(
                `${this.widget.templateSourcePath}src/WidgetName.editorPreview.${fileExtension}.ejs`,
                `src/${this.widget.name}.editorPreview.${fileExtension}`
            );
            this._copyTemplate(
                `${this.widget.templateSourcePath}src/ui/WidgetName.css${this.widget.usesFullTemplate ? ".ejs" : ""}`,
                `src/ui/${this.widget.name}.css`
            );

            if (this.widget.usesFullTemplate) {
                this._copyFile(
                    `${this.widget.templateSourcePath}${widgetSrcFolder}Alert.${fileExtension}.ejs`,
                    `${widgetSrcFolder}Alert.${fileExtension}`
                );
            }
        } else if (this.widget.usesFullTemplate) {
            this._copyFile(
                `${this.widget.templateSourcePath}src/ui/styles.${this.widget.fileExtension}`,
                `src/ui/styles.${this.widget.fileExtension}`
            );
        }
    }

    _writeCompilerOptions() {
        if (this.widget.isLanguageTS) {
            this._copyFile("commons/tsconfig.json", "tsconfig.json");
        }
    }

    _writeUtilityFiles() {
        this._copyTemplate("commons/_gitignore", ".gitignore", {
            projectIgnorePath: this.widget.projectPath.replace(/\.\//g, "")
        });
        this._copyFile(`commons/eslintrc.${this.widget.isLanguageTS ? "ts" : "js"}.js`, ".eslintrc.js");
        this._copyFile("commons/prettier.config.js", "prettier.config.js");
        this._copyTemplate("commons/.prettierignore", ".prettierignore", {
            projectIgnorePath: this.widget.projectPath.replace(/\.\//g, "")
        });
        this._copyFile("commons/.gitattributes", ".gitattributes");

        if (this.widget.license) {
            switch (this.widget.license.toLowerCase()) {
                case "apache-2.0":
                    this._copyTemplate("licenses/APACHE2.ejs", "LICENSE");
                    break;
                case "mit":
                    this._copyTemplate("licenses/MIT.ejs", "LICENSE");
                    break;
                default:
                    break;
            }
        }
    }

    _writeUnitTests() {
        const fileExtension = `${this.widget.fileExtension}x`;

        if (this.widget.hasUnitTests) {
            if (this.widget.isPlatformWeb) {
                if (this.widget.usesFullTemplate) {
                    this._copyFile(
                        `${this.widget.templateSourcePath}${widgetSrcFolder}/__tests__/Alert.spec.${fileExtension}.ejs`,
                        `${widgetSrcFolder}/__tests__/Alert.spec.${fileExtension}`
                    );
                    this._copyTemplate(
                        `${this.widget.templateSourcePath}${widgetSrcFolder}/__tests__/BadgeSample.spec.${fileExtension}.ejs`,
                        `${widgetSrcFolder}/__tests__/BadgeSample.spec.${fileExtension}`
                    );
                } else {
                    this._copyFile(
                        `${this.widget.templateSourcePath}${widgetSrcFolder}/__tests__/HelloWorldSample.spec.${fileExtension}.ejs`,
                        `${widgetSrcFolder}/__tests__/HelloWorldSample.spec.${fileExtension}`
                    );
                }
            } else {
                if (this.widget.usesFullTemplate) {
                    this._copyFile(
                        `${this.widget.templateSourcePath}${widgetSrcFolder}/__tests__/Badge.spec.${fileExtension}.ejs`,
                        `${widgetSrcFolder}/__tests__/Badge.spec.${fileExtension}`
                    );
                } else {
                    this._copyFile(
                        `${this.widget.templateSourcePath}${widgetSrcFolder}/__tests__/HelloWorld.spec.${fileExtension}.ejs`,
                        `${widgetSrcFolder}/__tests__/HelloWorld.spec.${fileExtension}`
                    );
                }
            }
        }
    }

    _writeEndToEndTests() {
        if (this.widget.hasE2eTests && this.widget.isPlatformWeb) {
            if (this.widget.isLanguageTS) {
                this._copyFile(`${this.widget.templateSourcePath}tests/tsconfig.json`, "cypress/tsconfig.json");
            }

            this._copyTemplate(
                `${this.widget.templateSourcePath}tests/e2e/WidgetName.spec.${this.widget.fileExtension}.ejs`,
                `cypress/e2e/${this.widget.name}.spec.${this.widget.fileExtension}`
            );
        }
    }

    _copyFile(source, destination) {
        this.fs.copy(this.templatePath(source), this.destinationPath(destination), { globOptions: { noext: true } });
    }

    _copyTemplate(source, destination, replaceVariable = this.widget) {
        this.fs.copyTpl(
            this.templatePath(source),
            this.destinationPath(destination),
            replaceVariable,
            {},
            { globOptions: { noext: true } }
        );
    }
}

module.exports = MxGenerator;
