import { describe, expect, it } from "vitest";
import {
  buildHeatmap,
  buildLibraryAnalytics,
  computeEtas,
  computeFunnel,
  computeMonthlySeries,
  computePace,
  computeQueue,
  computeStreaks,
  computeWeekdayProfile,
  computeWip,
  dailyPages,
  formatEtaDuration,
  projectAnnual,
  type AnalyticsBook,
  type AnalyticsLog,
} from "./analytics";

function makeBook(overrides: Partial<AnalyticsBook> & { id: string }): AnalyticsBook {
  return {
    title: `Livro ${overrides.id}`,
    status: "reading",
    tags: [],
    totalPages: 300,
    currentPage: 100,
    startedAt: "2026-11-01",
    finishedDate: null,
    ...overrides,
  };
}

describe("library analytics — ETA & estagnação (RN-30)", () => {
  const today = "2026-12-01";

  it("usa o ritmo 30d do próprio livro quando há >= 3 sessões e >= 7 dias de histórico", () => {
    const book = makeBook({
      id: "b1",
      tags: ["sci-fi"],
      totalPages: 300,
      currentPage: 100,
      startedAt: "2026-11-20",
    });
    // Histórico de 10 dias (2026-11-22..2026-12-01), 3 sessões somando 100 pág => 10 pág/dia
    const logs: AnalyticsLog[] = [
      { bookId: "b1", date: "2026-11-22", pagesReadDelta: 40 },
      { bookId: "b1", date: "2026-11-26", pagesReadDelta: 30 },
      { bookId: "b1", date: "2026-12-01", pagesReadDelta: 30 },
    ];

    const etas = computeEtas([book], logs, today);
    const eta = etas.b1;
    expect(eta.state).toBe("ok");
    expect(eta.source).toBe("book");
    expect(eta.tag).toBeNull();
    expect(eta.remainingPages).toBe(200);
    expect(eta.pacePerDay).toBe(10);
    expect(eta.etaDays).toBe(20);
    expect(eta.etaDate).toBe("2026-12-21");
    expect(eta.daysSinceLastLog).toBe(0);
  });

  it("faz fallback para a média da tag principal quando o livro tem < 3 sessões ou < 7 dias", () => {
    const readingBook = makeBook({
      id: "b_new",
      tags: ["Sci-Fi"],
      totalPages: 250,
      currentPage: 50,
      startedAt: "2026-11-29",
    });
    // Outro livro da mesma tag (case-insensitive): 10 dias (2026-10-01..2026-10-10), 4 sessões, 200 pág => 20 pág/dia
    const finishedSameTag = makeBook({
      id: "b_scifi",
      status: "finished",
      tags: ["sci-fi"],
      totalPages: 200,
      currentPage: 200,
      finishedDate: "2026-10-10",
    });
    // Livro de outra tag com ritmo diferente (5 pág/dia) — não deve contaminar o fallback da tag
    const finishedOtherTag = makeBook({
      id: "b_tech",
      status: "finished",
      tags: ["tecnologia"],
      totalPages: 100,
      currentPage: 100,
      finishedDate: "2026-09-20",
    });

    const logs: AnalyticsLog[] = [
      // Só 2 sessões no livro atual (< 3)
      { bookId: "b_new", date: "2026-11-29", pagesReadDelta: 25 },
      { bookId: "b_new", date: "2026-11-30", pagesReadDelta: 25 },
      // Livro sci-fi: 200 pág em 10 dias = 20 pág/dia
      { bookId: "b_scifi", date: "2026-10-01", pagesReadDelta: 50 },
      { bookId: "b_scifi", date: "2026-10-04", pagesReadDelta: 50 },
      { bookId: "b_scifi", date: "2026-10-07", pagesReadDelta: 50 },
      { bookId: "b_scifi", date: "2026-10-10", pagesReadDelta: 50 },
      // Livro tecnologia: 100 pág em 20 dias = 5 pág/dia
      { bookId: "b_tech", date: "2026-09-01", pagesReadDelta: 30 },
      { bookId: "b_tech", date: "2026-09-10", pagesReadDelta: 35 },
      { bookId: "b_tech", date: "2026-09-20", pagesReadDelta: 35 },
    ];

    const etas = computeEtas(
      [readingBook, finishedSameTag, finishedOtherTag],
      logs,
      today
    );
    expect(etas.b_new.state).toBe("ok");
    expect(etas.b_new.source).toBe("tag");
    expect(etas.b_new.tag).toBe("Sci-Fi");
    expect(etas.b_new.pacePerDay).toBe(20);
    expect(etas.b_new.etaDays).toBe(10); // 200 / 20
  });

  it("faz fallback para a média geral quando a tag principal não tem histórico suficiente", () => {
    const readingBook = makeBook({
      id: "b_bio",
      tags: ["biografia"],
      totalPages: 240,
      currentPage: 40,
      startedAt: "2026-11-28",
    });
    // 3 sessões em apenas 4 dias (< 7 dias) => deve cair no fallback
    const otherBook = makeBook({
      id: "b_other",
      status: "finished",
      tags: ["história"],
      totalPages: 100,
      currentPage: 100,
      finishedDate: "2026-10-10",
    });

    const logs: AnalyticsLog[] = [
      { bookId: "b_bio", date: "2026-11-28", pagesReadDelta: 15 },
      { bookId: "b_bio", date: "2026-11-29", pagesReadDelta: 15 },
      { bookId: "b_bio", date: "2026-11-30", pagesReadDelta: 10 },
      // Outro livro: 100 pág em 10 dias = 10 pág/dia
      { bookId: "b_other", date: "2026-10-01", pagesReadDelta: 30 },
      { bookId: "b_other", date: "2026-10-05", pagesReadDelta: 35 },
      { bookId: "b_other", date: "2026-10-10", pagesReadDelta: 35 },
    ];

    const etas = computeEtas([readingBook, otherBook], logs, today);
    expect(etas.b_bio.state).toBe("ok");
    expect(etas.b_bio.source).toBe("global");
    expect(etas.b_bio.pacePerDay).toBe(10);
    expect(etas.b_bio.etaDays).toBe(20); // 200 / 10
  });

  it("marca livro como Estagnado quando está sem log há > 14 dias (mas não exatamente 14 dias)", () => {
    const stagnantBook = makeBook({
      id: "b_old",
      totalPages: 300,
      currentPage: 120,
      startedAt: "2026-10-01",
    });
    const borderBook = makeBook({
      id: "b_14d",
      totalPages: 300,
      currentPage: 120,
      startedAt: "2026-11-01",
    });
    const noLogsOldStart = makeBook({
      id: "b_nostartlog",
      totalPages: 200,
      currentPage: 0,
      startedAt: "2026-11-10", // 21 dias atrás
    });

    const logs: AnalyticsLog[] = [
      // 15 dias atrás -> estagnado
      { bookId: "b_old", date: "2026-11-16", pagesReadDelta: 40 },
      // Exatamente 14 dias atrás -> ainda ativo
      { bookId: "b_14d", date: "2026-11-05", pagesReadDelta: 40 },
      { bookId: "b_14d", date: "2026-11-10", pagesReadDelta: 40 },
      { bookId: "b_14d", date: "2026-11-17", pagesReadDelta: 40 },
    ];

    const etas = computeEtas([stagnantBook, borderBook, noLogsOldStart], logs, today);

    expect(etas.b_old.state).toBe("stagnant");
    expect(etas.b_old.daysSinceLastLog).toBe(15);
    expect(etas.b_old.etaDays).toBeNull();

    expect(etas.b_14d.state).toBe("ok");
    expect(etas.b_14d.daysSinceLastLog).toBe(14);

    expect(etas.b_nostartlog.state).toBe("stagnant");
    expect(etas.b_nostartlog.daysSinceLastLog).toBe(21);
  });

  it("retorna 'no_total' quando não há total_pages e 'completed' quando currentPage >= totalPages", () => {
    const noTotal = makeBook({
      id: "b_nototal",
      totalPages: null,
      currentPage: 45,
      startedAt: "2026-11-28",
    });
    const donePages = makeBook({
      id: "b_done",
      totalPages: 180,
      currentPage: 180,
      startedAt: "2026-11-20",
    });
    const noPace = makeBook({
      id: "b_nopace",
      totalPages: 200,
      currentPage: 0,
      startedAt: "2026-12-01",
    });

    const logs: AnalyticsLog[] = [
      { bookId: "b_nototal", date: "2026-11-30", pagesReadDelta: 0 },
    ];

    const etas = computeEtas([noTotal, donePages, noPace], logs, today);
    expect(etas.b_nototal.state).toBe("no_total");
    expect(etas.b_done.state).toBe("completed");
    expect(etas.b_done.etaDays).toBe(0);
    expect(etas.b_nopace.state).toBe("no_pace");
  });

  it("formata durações de ETA em português legível", () => {
    expect(formatEtaDuration(0)).toBe("agora");
    expect(formatEtaDuration(1)).toBe("~1 dia");
    expect(formatEtaDuration(12)).toBe("~12 dias");
    expect(formatEtaDuration(90)).toBe("~3 meses");
    expect(formatEtaDuration(400)).toBe("> 1 ano");
  });
});

describe("library analytics — streaks, ritmo, série mensal e projeção anual", () => {
  const today = "2026-12-01";

  it("calcula streak atual (ativo hoje ou até ontem), recorde e ignora datas futuras", () => {
    const sActiveToday = computeStreaks(
      [
        "2026-10-01",
        "2026-10-02",
        "2026-10-03",
        "2026-10-04",
        "2026-10-05", // recorde = 5
        "2026-11-29",
        "2026-11-30",
        "2026-12-01", // atual = 3
        "2026-12-05", // futuro -> ignorado
      ],
      today
    );
    expect(sActiveToday).toEqual({
      current: 3,
      best: 5,
      activeToday: true,
      lastActiveDate: "2026-12-01",
    });

    const sYesterdayAlive = computeStreaks(["2026-11-29", "2026-11-30"], today);
    expect(sYesterdayAlive.current).toBe(2);
    expect(sYesterdayAlive.best).toBe(2);
    expect(sYesterdayAlive.activeToday).toBe(false);

    const sBroken = computeStreaks(["2026-11-27", "2026-11-28"], today);
    expect(sBroken.current).toBe(0);
    expect(sBroken.best).toBe(2);

    const sEmpty = computeStreaks([], today);
    expect(sEmpty).toEqual({
      current: 0,
      best: 0,
      activeToday: false,
      lastActiveDate: null,
    });
  });

  it("calcula páginas/dia corrido e ativo para 7D, 30D e 90D", () => {
    const daily = dailyPages([
      { bookId: "b1", date: "2026-12-01", pagesReadDelta: 21 },
      { bookId: "b1", date: "2026-11-29", pagesReadDelta: 14 },
      { bookId: "b1", date: "2026-11-10", pagesReadDelta: 25 },
      { bookId: "b1", date: "2026-09-20", pagesReadDelta: 30 },
    ]);

    const [w7, w30, w90] = computePace(daily, today);
    expect(w7).toEqual({
      days: 7,
      pages: 35,
      activeDays: 2,
      perCalendarDay: 5,
      perActiveDay: 17.5,
    });
    expect(w30.pages).toBe(60);
    expect(w30.activeDays).toBe(3);
    expect(w30.perCalendarDay).toBe(2);
    expect(w30.perActiveDay).toBe(20);
    expect(w90.pages).toBe(90);
    expect(w90.activeDays).toBe(4);
    expect(w90.perCalendarDay).toBe(1);
    expect(w90.perActiveDay).toBe(22.5);
  });

  it("monta série mensal com páginas, dias ativos e livros concluídos", () => {
    const daily = dailyPages([
      { bookId: "b1", date: "2026-11-05", pagesReadDelta: 30 },
      { bookId: "b2", date: "2026-11-05", pagesReadDelta: 20 },
      { bookId: "b1", date: "2026-11-12", pagesReadDelta: 40 },
      { bookId: "b2", date: "2026-12-01", pagesReadDelta: 15 },
    ]);
    const books: AnalyticsBook[] = [
      makeBook({ id: "b1", status: "finished", finishedDate: "2026-11-15" }),
      makeBook({ id: "b2", status: "finished", finishedDate: "2026-12-01" }),
    ];

    const series = computeMonthlySeries(daily, books, today, 3);
    expect(series).toEqual([
      { month: "2026-10", pages: 0, activeDays: 0, booksFinished: 0 },
      { month: "2026-11", pages: 90, activeDays: 2, booksFinished: 1 },
      { month: "2026-12", pages: 15, activeDays: 1, booksFinished: 1 },
    ]);
  });

  it("projeta ritmo anual de livros e páginas contra as metas configuradas", () => {
    // 2026-07-02 = dia 183 de 365 (~50.14% do ano)
    const proj = projectAnnual({
      today: "2026-07-02",
      goals: { booksPerYear: 12, pagesPerDay: 20 },
      booksFinishedYtd: 8,
      pagesYtd: 3000,
    });

    expect(proj.year).toBe(2026);
    expect(proj.daysInYear).toBe(365);
    expect(proj.daysElapsed).toBe(183);
    expect(proj.reliable).toBe(true);
    expect(proj.booksProjected).toBe(16); // 8 / 183 * 365 ≈ 15.95 -> 16.0
    expect(proj.booksOnTrack).toBe(true);
    expect(proj.pagesGoal).toBe(7300);
    expect(proj.pagesProjected).toBe(5984);
    expect(proj.pagesOnTrack).toBe(false);
    expect(proj.booksNeededPerMonth).toBeGreaterThan(0);

    const early = projectAnnual({
      today: "2026-01-05",
      goals: { booksPerYear: 12, pagesPerDay: 20 },
      booksFinishedYtd: 1,
      pagesYtd: 100,
    });
    expect(early.reliable).toBe(false);
  });

  it("gera heatmap semanal alinhado Segunda->Domingo e perfil por dia da semana", () => {
    const daily = dailyPages([
      { bookId: "b1", date: "2026-11-30", pagesReadDelta: 10 }, // Segunda
      { bookId: "b1", date: "2026-11-23", pagesReadDelta: 20 }, // Segunda
      { bookId: "b1", date: "2026-11-16", pagesReadDelta: 30 }, // Segunda
      { bookId: "b1", date: "2026-12-01", pagesReadDelta: 40 }, // Terça
    ]);

    const hm = buildHeatmap(daily, today);
    expect(hm.weeks.length).toBeGreaterThanOrEqual(52);
    expect(hm.weeks.every((w) => w.length === 7)).toBe(true);
    expect(hm.activeDays).toBe(4);
    expect(hm.maxPages).toBe(40);
    const flat = hm.weeks.flat();
    expect(flat.find((c) => c.date === "2026-11-30")?.level).toBe(1);
    expect(flat.find((c) => c.date === "2026-12-01")?.level).toBe(4);
    // Dias futuros da semana atual (ex: 2026-12-02) ficam marcados como future e páginas 0
    expect(flat.find((c) => c.date === "2026-12-02")?.future).toBe(true);

    const weekdays = computeWeekdayProfile(daily, today, 90);
    expect(weekdays).toHaveLength(7);
    expect(weekdays[0].label).toBe("Seg");
    expect(weekdays[0].pages).toBe(60);
    expect(weekdays[0].activeDays).toBe(3);
    expect(weekdays[1].label).toBe("Ter");
    expect(weekdays[1].pages).toBe(40);
    expect(weekdays[1].activeDays).toBe(1);
  });
});

describe("library analytics — funil, abandono, WIP e fila to_read", () => {
  const today = "2026-12-01";

  it("calcula taxas de conclusão/abandono sobre iniciados e ponto médio de abandono (%)", () => {
    const books: AnalyticsBook[] = [
      makeBook({ id: "f1", status: "finished", finishedDate: "2026-05-10" }),
      makeBook({ id: "f2", status: "finished", finishedDate: "2026-08-10" }),
      makeBook({ id: "r1", status: "reading" }),
      makeBook({ id: "a1", status: "abandoned", currentPage: 50, totalPages: 200 }), // 25%
      makeBook({ id: "a2", status: "abandoned", currentPage: 150, totalPages: 200 }), // 75%
      makeBook({ id: "a3", status: "abandoned", currentPage: 30, totalPages: null }), // sem total -> fora da amostra %
      makeBook({ id: "q1", status: "to_read" }), // não entra em iniciados
    ];

    const funnel = computeFunnel(books);
    expect(funnel.started).toBe(6);
    expect(funnel.finished).toBe(2);
    expect(funnel.abandoned).toBe(3);
    expect(funnel.reading).toBe(1);
    expect(funnel.completionRatePct).toBe(33);
    expect(funnel.abandonRatePct).toBe(50);
    expect(funnel.inProgressPct).toBe(17);
    expect(funnel.abandonMidpointPct).toBe(50);
    expect(funnel.abandonMidpointMedianPct).toBe(50);
    expect(funnel.abandonMidpointSample).toBe(2);
  });

  it("calcula WIP simultâneo separando ativos e estagnados", () => {
    const books: AnalyticsBook[] = [
      makeBook({ id: "r1", status: "reading", startedAt: "2026-11-25" }),
      makeBook({ id: "r2", status: "reading", startedAt: "2026-10-01" }),
      makeBook({ id: "r3", status: "reading", startedAt: "2026-11-29" }),
    ];
    const logs: AnalyticsLog[] = [
      { bookId: "r1", date: "2026-11-30", pagesReadDelta: 20 },
      { bookId: "r2", date: "2026-10-15", pagesReadDelta: 10 }, // estagnado (>14d)
      { bookId: "r3", date: "2026-12-01", pagesReadDelta: 15 },
    ];

    const etas = computeEtas(books, logs, today);
    const wip = computeWip(etas);
    expect(wip).toEqual({ total: 3, active: 2, stagnant: 1 });
  });

  it("estima tempo para zerar a fila to_read com base no ritmo anual de concluídos", () => {
    // Histórico >= 1 ano: 6 concluídos nos últimos 365 dias => 6 livros/ano; 9 na fila => 1.5 anos / 18 meses
    const books: AnalyticsBook[] = [
      makeBook({ id: "old", status: "finished", finishedDate: "2025-01-10" }),
      ...Array.from({ length: 6 }, (_, i) =>
        makeBook({
          id: `f${i}`,
          status: "finished",
          finishedDate: `2026-0${i + 2}-15`,
        })
      ),
      ...Array.from({ length: 9 }, (_, i) =>
        makeBook({ id: `q${i}`, status: "to_read" })
      ),
    ];

    const queue = computeQueue(books, today);
    expect(queue.toRead).toBe(9);
    expect(queue.finishedPerYear).toBe(6);
    expect(queue.yearsToClear).toBe(1.5);
    expect(queue.monthsToClear).toBe(18);

    // Sem livros concluídos -> ritmo null
    const noFinished = computeQueue([makeBook({ id: "q", status: "to_read" })], today);
    expect(noFinished.toRead).toBe(1);
    expect(noFinished.finishedPerYear).toBeNull();
    expect(noFinished.yearsToClear).toBeNull();
    expect(noFinished.monthsToClear).toBeNull();
  });

  it("integra tudo no agregador buildLibraryAnalytics", () => {
    const books: AnalyticsBook[] = [
      makeBook({ id: "r1", status: "reading", tags: ["sci-fi"], totalPages: 200, currentPage: 100 }),
      makeBook({ id: "f1", status: "finished", tags: ["sci-fi"], finishedDate: "2026-11-10" }),
      makeBook({ id: "q1", status: "to_read" }),
    ];
    const logs: AnalyticsLog[] = [
      { bookId: "r1", date: "2026-11-20", pagesReadDelta: 40 },
      { bookId: "r1", date: "2026-11-25", pagesReadDelta: 30 },
      { bookId: "r1", date: "2026-12-01", pagesReadDelta: 30 },
    ];

    const res = buildLibraryAnalytics({
      books,
      logs,
      goals: { booksPerYear: 10, pagesPerDay: 25 },
      today,
    });

    expect(res.goals).toEqual({ booksPerYear: 10, pagesPerDay: 25 });
    expect(res.pace).toHaveLength(3);
    expect(res.monthly).toHaveLength(12);
    expect(res.projection.booksFinished).toBe(1);
    expect(res.projection.pagesYtd).toBe(100);
    expect(res.streak.current).toBe(1);
    expect(res.etas.r1.state).toBe("ok");
    expect(res.wip).toEqual({ total: 1, active: 1, stagnant: 0 });
    expect(res.queue.toRead).toBe(1);
  });
});
