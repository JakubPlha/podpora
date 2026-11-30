const form = document.getElementById("question-form");
const textarea = document.getElementById("question");
const answerDiv = document.getElementById("answer");
const submitButton = form.querySelector("button");
const documentationUrl = new URL("docs/podpora.md", document.currentScript.src);

const stopWords = new Set([
    "a", "aby", "ale", "co", "do", "jak", "jaky", "jaka", "jake", "je",
    "jsou", "kde", "kdy", "mi", "na", "ne", "nebo", "o", "po", "pro",
    "proc", "se", "si", "s", "to", "ten", "ta", "te", "uz", "v", "ve",
    "z", "za"
]);

const searchAliases = {
    penize: ["refundace", "vraceni", "platba", "objednavka"],
    prachy: ["refundace", "vraceni", "platba", "objednavka"],
    vratit: ["refundace", "vraceni", "platba", "objednavka"],
    vratite: ["refundace", "vraceni", "platba", "objednavka"],
    refund: ["refundace", "vraceni", "platba", "objednavka"],
    spadla: ["pada", "padani", "spadne"],
    spadne: ["pada", "padani", "spadne"],
    crash: ["pada", "padani", "spadne"],
    crashuje: ["pada", "padani", "spadne"],
    seka: ["vykon", "fps", "seka", "sekani"],
    sekani: ["vykon", "fps", "seka", "sekani"],
    laguje: ["vykon", "fps", "seka", "sekani"],
    prihlasit: ["prihlaseni", "ucet", "heslo"],
    login: ["prihlaseni", "ucet", "heslo"],
    nevidim: ["nezobrazuje", "knihovne", "zakoupena", "dlc"],
    nezobrazuje: ["nezobrazuje", "knihovne", "zakoupena", "dlc"]
};

function normalize(value) {
    return value
        .toLocaleLowerCase("cs-CZ")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

function getTokens(value) {
    return normalize(value)
        .split(/\s+/)
        .filter((token) => token && (token.length >= 3 || /^[a-z]\d{2,}$/.test(token)))
        .filter((token) => !stopWords.has(token));
}

function parseSections(markdown) {
    const sections = [];
    let category = "";
    let currentSection = null;
    let categoryLines = [];

    function saveCategoryContent() {
        const content = categoryLines.join("\n").trim();
        if (category && content && content.replace(/---/g, "").trim()) {
            sections.push({ category: "", title: category, content });
        }
        categoryLines = [];
    }

    function saveCurrentSection() {
        if (currentSection) {
            const content = currentSection.lines.join("\n").trim();
            if (content) {
                sections.push({
                    category: currentSection.category,
                    title: currentSection.title,
                    content
                });
            }
        }
        currentSection = null;
    }

    for (const line of markdown.split(/\r?\n/)) {
        const categoryHeading = line.match(/^#\s+(.+?)\s*#*\s*$/);
        if (categoryHeading) {
            saveCurrentSection();
            saveCategoryContent();
            category = categoryHeading[1].trim();
            continue;
        }

        const sectionHeading = line.match(/^##\s+(.+?)\s*#*\s*$/);
        if (sectionHeading) {
            saveCategoryContent();
            saveCurrentSection();
            currentSection = {
                category,
                title: sectionHeading[1].trim(),
                lines: []
            };
            continue;
        }

        if (currentSection) {
            currentSection.lines.push(line);
        } else {
            categoryLines.push(line);
        }
    }

    saveCurrentSection();
    saveCategoryContent();
    return sections;
}

function matchesToken(queryToken, documentToken) {
    if (queryToken === documentToken) {
        return 2;
    }

    return queryToken.length >= 4
        && documentToken.length >= 4
        && queryToken.slice(0, 4) === documentToken.slice(0, 4)
        ? 1
        : 0;
}

function findBestSection(question, sections) {
    const questionTokens = getTokens(question);
    const errorCodes = questionTokens.filter((token) => /^[a-z]\d{2,}$/.test(token));
    const searchableSections = sections.filter((section) =>
        !normalize(section.category).includes("priklady spravneho chovani")
    );

    if (errorCodes.length) {
        const matchingCodeSection = searchableSections.find((section) => {
            const documentTokens = getTokens(`${section.title} ${section.content}`);
            return errorCodes.some((code) => documentTokens.includes(code));
        });
        return matchingCodeSection || null;
    }

    const expandedTokens = new Set(questionTokens);
    for (const token of questionTokens) {
        for (const alias of searchAliases[token] || []) {
            expandedTokens.add(alias);
        }
    }

    const directTokens = Array.from(new Set(questionTokens));
    const aliasTokens = Array.from(expandedTokens).filter((token) =>
        !directTokens.includes(token)
    );
    if (!directTokens.length) {
        return null;
    }

    const indexedSections = searchableSections.map((section) => ({
        section,
        titleTokens: getTokens(`${section.category} ${section.title}`),
        contentTokens: getTokens(section.content)
    }));

    const uniqueHeadingMatches = directTokens
        .map((token) => indexedSections.filter(({ titleTokens }) =>
            titleTokens.includes(token)
        ))
        .filter((matches) => matches.length === 1);
    if (uniqueHeadingMatches.length) {
        return uniqueHeadingMatches[0][0].section;
    }

    const scoredSections = indexedSections.map((indexedSection) => {
        let score = 0;
        let matchedTitle = false;

        for (const queryToken of [...directTokens, ...aliasTokens]) {
            const isDirectToken = directTokens.includes(queryToken);
            const documentFrequency = indexedSections.filter(({ titleTokens, contentTokens }) =>
                titleTokens.some((token) => matchesToken(queryToken, token) > 0)
                || contentTokens.some((token) => matchesToken(queryToken, token) > 0)
            ).length;
            const rarity = 1 + Math.log((indexedSections.length + 1) / (documentFrequency + 1));
            const titleMatch = Math.max(
                0,
                ...indexedSection.titleTokens.map((token) => matchesToken(queryToken, token))
            );
            const contentMatch = Math.max(
                0,
                ...indexedSection.contentTokens.map((token) => matchesToken(queryToken, token))
            );
            const relevance = isDirectToken ? 1 : 0.45;

            if (titleMatch) {
                score += (titleMatch === 2 ? 10 : 4) * rarity * relevance;
                matchedTitle = true;
            } else if (contentMatch) {
                score += (contentMatch === 2 ? 2 : 0.9) * rarity * relevance;
            }
        }

        return { section: indexedSection.section, score, matchedTitle };
    });

    scoredSections.sort((first, second) => second.score - first.score);
    const best = scoredSections[0];
    if (!best || (best.score < 2.5 && !best.matchedTitle)) {
        return null;
    }
    return best.section;
}

function formatSection(section) {
    const lines = section.content
        .split(/\r?\n/)
        .map((line) => line
            .replace(/^#{1,6}\s*/, "")
            .replace(/^>\s?/, "")
            .replace(/\*\*(.*?)\*\*/g, "$1")
            .replace(/`([^`]+)`/g, "$1")
        )
        .filter((line) =>
            !/^---+$/.test(line.trim())
            && !/\bAI\b/i.test(line)
            && !/Podpora nemá garantovat/i.test(line)
            && !/^Správný postup:/i.test(line.trim())
        )
        .map((line) => line
            .replace(/^Doporučený postup:/i, "Zkus prosím tento postup:")
            .replace(/Pokud se zákazník nemůže/gi, "Pokud se nemůžeš")
            .replace(
                /Pokud zákazník zakoupil hru a nevidí ji ve své knihovně/gi,
                "Pokud sis zakoupil hru a nevidíš ji ve své knihovně"
            )
            .replace(/Pokud se hra/gi, "Pokud se ti hra")
            .replace(/Pokud hra během/gi, "Pokud ti hra během")
            .replace(/Pokud zákazník zakoupil/gi, "Pokud sis zakoupil")
            .replace(/Pokud má zákazník/gi, "Pokud máš")
            .replace(/zda je zákazník přihlášen ke správnému účtu/gi, "že jsi přihlášený ke správnému účtu")
            .replace(/zda je přihlášen ke správnému účtu/gi, "že jsi přihlášený ke správnému účtu")
            .replace(/Žádost o vrácení platby musí obsahovat:/gi, "Pokud žádáš o vrácení platby, pošli nám:")
            .replace(/zákazník má poslat/gi, "pošli nám prosím")
            .replace(/vyžádejte si/gi, "pošli nám prosím")
            .replace(/Odhlaste se a znovu se přihlaste/gi, "Odhlas se a znovu se přihlas")
            .replace(/\bUkončete\b/g, "Ukonči")
            .replace(/\bSpusťte\b/g, "Spusť")
            .replace(/\bVyberte\b/g, "Vyber")
            .replace(/\bZvolte\b/g, "Zvol")
            .replace(/\bPočkejte\b/g, "Počkej")
            .replace(/\bOvěřte\b/g, "Ověř")
            .replace(/\bZkontrolujte\b/g, "Zkontroluj")
            .replace(/\bRestartujte\b/g, "Restartuj")
            .replace(/\bPoužijte\b/g, "Použij")
            .replace(/\bZkuste\b/g, "Zkus")
            .replace(/\bSnižte\b/g, "Sniž")
        );
    const content = lines
        .join("\n")
        .trim();
    const heading = section.title.replace(/^\d+\.\s*/, "");
    return `${heading}\n\n${content}`;
}

let sectionsPromise = null;

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const question = textarea.value.trim();
    if (!question) {
        answerDiv.textContent = "Nejdřív napiš dotaz.";
        return;
    }

    submitButton.disabled = true;
    answerDiv.textContent = "Hledám odpověď v dokumentaci…";

    try {
        if (!sectionsPromise) {
            sectionsPromise = fetch(documentationUrl)
                .then((response) => {
                    if (!response.ok) {
                        throw new Error(`Dokumentace se nepodařila načíst (${response.status}).`);
                    }
                    return response.text();
                })
                .then(parseSections);
        }
        const sections = await sectionsPromise;
        const section = findBestSection(question, sections);

        if (section) {
            answerDiv.textContent = formatSection(section);
        } else if (getTokens(question).some((token) => /^[a-z]\d{2,}$/.test(token))) {
            answerDiv.textContent =
                "Tato chyba není v dokumentaci popsána. Pošli přesné znění hlášky, " +
                "verzi hry a operační systém; problém bude potřeba předat pracovníkovi podpory.";
        } else {
            answerDiv.textContent =
                "V dokumentaci jsem nenašel odpovídající odpověď. Zkus dotaz formulovat jinak " +
                "nebo se obrať na pracovníka podpory.";
        }
        textarea.value = "";
    } catch (error) {
        sectionsPromise = null;
        console.error(error);
        answerDiv.textContent =
            "Nepodařilo se načíst dokumentaci. Zkontroluj, že je soubor docs/podpora.md nahraný na GitHub Pages.";
    } finally {
        submitButton.disabled = false;
    }
});
