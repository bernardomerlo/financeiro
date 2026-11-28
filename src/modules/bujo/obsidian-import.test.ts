import { describe, expect, it } from "vitest";
import {
  parseObsidianAnnualLog,
  parseObsidianDayMarkdown,
  parseObsidianMonthMarkdown,
  parseObsidianSleepDuration,
} from "./obsidian-import";

describe("Obsidian BuJo 2026 importer parser", () => {
  it("parses valid sleep durations and handles the '7h 34h' typo cleanly", () => {
    expect(parseObsidianSleepDuration("7h 35m")).toBe(455);
    expect(parseObsidianSleepDuration("7h 34h")).toBe(454);
    expect(parseObsidianSleepDuration("8h")).toBe(480);
    expect(parseObsidianSleepDuration("45m")).toBe(45);
    expect(parseObsidianSleepDuration("")).toBeNull();
  });

  it("extracts classic and structured day notes, stripping [[Month]] footers and wikilinks in tasks", () => {
    const classicDay = `---
sono: 8h 6m
nota sono: 83
academia: false
vitamina: true
leitura: true
---
### Tarefas
\`\`\`tasks
not done
path includes 2026-02-14
\`\`\`
- [x] Revisar [[Projeto TCC]]

### Considerações do dia

Dia produtivo no estudo!

[[Fevereiro]]`;

    const parsedClassic = parseObsidianDayMarkdown("2026-02-15", classicDay);
    expect(parsedClassic.sleepMinutesOverride).toBe(486);
    expect(parsedClassic.sleepScoreOverride).toBe(83);
    expect(parsedClassic.gymOverride).toBeNull(); // false keeps auto mode open
    expect(parsedClassic.vitamin).toBe(1);
    expect(parsedClassic.readingOverride).toBe(1);
    expect(parsedClassic.todayNote).toBe("Dia produtivo no estudo!");
    expect(parsedClassic.tasks).toHaveLength(1);
    expect(parsedClassic.tasks[0].title).toBe("Revisar Projeto TCC");
    expect(parsedClassic.tasks[0].status).toBe("done");

    const structuredDay = `---
sono: 7h 51m
nota sono: 59
academia: true
cardio: false
leitura: false
---
### Tarefas
- [ ] Subir deploy
\t- [x] Rodar testes
### Considerações do dia
#### Ontem:

#### Hoje:
ultimo dia de aula na faesa...

[[Novembro]]`;

    const parsedStruct = parseObsidianDayMarkdown("2026-11-26", structuredDay);
    expect(parsedStruct.gymOverride).toBe(1);
    expect(parsedStruct.cardioOverride).toBeNull();
    expect(parsedStruct.todayNote).toBe("ultimo dia de aula na faesa...");
    expect(parsedStruct.yesterdayNote).toBeNull();
    expect(parsedStruct.tasks).toHaveLength(2);
    expect(parsedStruct.tasks[1].parentId).toBe(parsedStruct.tasks[0].id);
  });

  it("stops Considerações before ## Gráficos so empty months never pull dataviewjs code", () => {
    const abril = `
![[Log Anual#Abril]]

\`\`\`dataviewjs
const x = 1;
\`\`\`

## Considerações
## Gráficos

\`\`\`dataviewjs
window.renderChart({}, this.container);
\`\`\`
`;
    const parsedAbril = parseObsidianMonthMarkdown("2026-04", abril);
    expect(parsedAbril.considerationsMarkdown).toBe("");

    const nov = `
## Considerações

ta cabando o ano, EL NINHO.

## Gráficos
`;
    const parsedNov = parseObsidianMonthMarkdown("2026-11", nov);
    expect(parsedNov.considerationsMarkdown).toBe("ta cabando o ano, EL NINHO.");
  });

  it("parses Log Anual goals, cancelled ranges, URLs, and date-grouped commitments cleanly", () => {
    const logAnual = `
## Objetivos Anuais
- [x] Ler mais livros
- [ ] Estudar [[Javascript]]

---
# Log Mensal

## Agosto
- [x] ~~[[2026-08-10]] - GH-300 GitHub Copilot dia 1 - Cancelado~~

## Novembro
- [ ] [[2026-11-26]]
\t- [ ] Avaliação - [[Sistemas distribuídos]]
- [ ] [[2026-11-29]] - ENADE - [[Tópicos Especiais II]]

## Dezembro
- [ ] ver TCE https://selecao.es.gov.br/painel-candidato
`;
    const parsed = parseObsidianAnnualLog(2026, logAnual);
    expect(parsed.goals).toHaveLength(2);
    expect(parsed.goals[1].title).toBe("Estudar Javascript");

    expect(parsed.commitments).toHaveLength(4);
    expect(parsed.commitments[0].status).toBe("cancelled");
    expect(parsed.commitments[0].date).toBe("2026-08-10");
    expect(parsed.commitments[1].date).toBe("2026-11-26");
    expect(parsed.commitments[1].parentId).toBeNull();
    expect(parsed.commitments[1].title).toBe("Avaliação - Sistemas distribuídos");
    expect(parsed.commitments[2].title).toBe("ENADE - Tópicos Especiais II");
    expect(parsed.commitments[3].date).toBeNull();
    expect(parsed.commitments[3].month).toBe(12);
    expect(parsed.commitments[3].url).toBe("https://selecao.es.gov.br/painel-candidato");
  });
});
