const CLI_OPTIONS = [
    {
        name: "default",
        spec: {
            type: Boolean,
            alias: "defaults",
            description: "Use default values for all prompts",
            default: false
        }
    },
    { name: "name", spec: { type: String, description: "Widget name" } },
    { name: "description", spec: { type: String, description: "Widget description" } },
    { name: "organization", spec: { type: String, description: "Organization name" } },
    { name: "copyright", spec: { type: String, description: "Copyright text" } },
    { name: "license", spec: { type: String, description: "License identifier" } },
    { name: "version", spec: { type: String, description: "Widget version" } },
    { name: "author", spec: { type: String, description: "Author name" } },
    { name: "projectPath", spec: { type: String, description: "Mendix project path" } },
    { name: "programmingLanguage", spec: { type: String, description: "Programming language" } },
    { name: "programmingStyle", spec: { type: String, description: "Component style" } },
    { name: "platform", spec: { type: String, description: "Target platform (web/native)" } },
    { name: "boilerplate", spec: { type: String, description: "Widget template type" } },
    { name: "hasUnitTests", spec: { type: Boolean, description: "Include unit tests" } },
    { name: "hasE2eTests", spec: { type: Boolean, description: "Include end-to-end tests (web only)" } }
];

async function resolvePrompts(prompts, cliOptions, useDefaults, promptFn) {
    const answers = {};
    const sources = {};
    const promptsToAsk = [];
    const getDefaultValue = prompt => (typeof prompt.default === "function" ? prompt.default() : prompt.default);

    for (const prompt of prompts) {
        if (cliOptions[prompt.name] !== undefined) {
            answers[prompt.name] = cliOptions[prompt.name];
            sources[prompt.name] = { value: cliOptions[prompt.name], source: "provided" };
        } else if (useDefaults) {
            const value = getDefaultValue(prompt);
            answers[prompt.name] = value;
            sources[prompt.name] = { value, source: "default" };
        } else {
            promptsToAsk.push(prompt);
        }
    }

    if (promptsToAsk.length > 0) {
        const answered = await promptFn(promptsToAsk);
        for (const [name, value] of Object.entries(answered)) {
            answers[name] = value;
            sources[name] = { value, source: "provided" };
        }
    }

    return { answers, sources };
}

function logAnswerSummary(allPrompts, sources, logFn) {
    logFn("\nSelected options:");
    for (const prompt of allPrompts) {
        const name = prompt.name;
        if (sources[name]) {
            const tag = sources[name].source === "default" ? "(default)" : "(provided)";
            const value = typeof sources[name].value === "string" ? sources[name].value : JSON.stringify(sources[name].value);
            logFn(`- ${name}: ${value} ${tag}`);
        }
    }
}

module.exports = { CLI_OPTIONS, resolvePrompts, logAnswerSummary };
