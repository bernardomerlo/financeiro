import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { fetchInitialCashflowData } from "@/app/actions";
import {
  addMonthsToYearMonth,
  calculateCashflowProjection,
} from "@/lib/cashflow-engine";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sessionCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!verifySessionToken(sessionCookie)) {
    return NextResponse.json(
      { ok: false, error: "Não autenticado." },
      { status: 401 }
    );
  }

  try {
    const cashflowData = await fetchInitialCashflowData();
    const centerYM = cashflowData.settings.referenceToday.slice(0, 7);
    const visibleYearMonths: [string, string, string] = [
      addMonthsToYearMonth(centerYM, -1),
      centerYM,
      addMonthsToYearMonth(centerYM, 1),
    ];

    const projection = calculateCashflowProjection({
      settings: cashflowData.settings,
      visibleYearMonths,
      transactions: cashflowData.transactions,
      dailyOverrides: cashflowData.dailyOverrides,
      recurringRules: cashflowData.recurringRules,
      recurringOccurrences: cashflowData.recurringOccurrences,
      includeSimulations: true,
    });

    const currentBalance =
      projection.todayRow?.projectedBalance ??
      cashflowData.settings.initialBalance;
    const centerMonthCol = projection.months[1];
    const endOfCenterMonthRow =
      centerMonthCol.days[centerMonthCol.days.length - 1] ?? null;
    const projectedEndOfMonth =
      endOfCenterMonthRow?.projectedBalance ?? currentBalance;

    return NextResponse.json({
      ok: true,
      currentBalance,
      projectedEndOfMonth,
      projectedQuarterEnd: projection.quarterEndRow?.projectedBalance,
      simulationImpact: projection.totalSimulationImpactOnCurrentMonth,
      cashflowData,
    });
  } catch (error) {
    console.error("GET /api/finance/header error:", error);
    return NextResponse.json(
      { ok: false, error: "Erro ao carregar resumo financeiro." },
      { status: 500 }
    );
  }
}
