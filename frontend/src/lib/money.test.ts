import { describe, expect, it } from "vitest"

import { currencyDecimals, feeBalance, formatMoney } from "./money"
import { dayString, localDay } from "./fee-refresh"
import { getBalanceDisplay } from "./api/fees"

describe("money display (finance report, Dec 2026)", () => {
  it("shows 3 decimals for the Libyan dinar and 2 for others", () => {
    expect(currencyDecimals("LYD")).toBe(3)
    expect(currencyDecimals("usd")).toBe(2)
    expect(formatMoney(100.555, "ل.د", "LYD")).toBe("ل.د 100.555")
    expect(formatMoney(1050, "ل.د", "LYD")).toBe("ل.د 1,050.000")
    expect(formatMoney(12.5, "$", "USD")).toBe("$ 12.50")
    expect(formatMoney(5, "", null)).toBe("5.00")
  })

  it("balance is always amount − paid; unpaid is not 0, overpaid is a credit", () => {
    expect(feeBalance(1050, 0)).toBe(1050)
    expect(feeBalance(100, 150.56)).toBe(-50.56)
    expect(getBalanceDisplay(0, 1050)).toMatchObject({ value: "1050", status: "pending" })
    expect(getBalanceDisplay(400, 1050)).toMatchObject({ value: "650", status: "partial" })
    expect(getBalanceDisplay(1050, 1050)).toMatchObject({ value: "0", status: "cleared" })
    expect(getBalanceDisplay(150.56, 100)).toMatchObject({ value: "-50.56", status: "credit" })
  })

  it("payment days are calendar days", () => {
    expect(dayString(2026, 11, 16)).toBe("2026-12-16")
    expect(localDay(new Date(2026, 11, 16, 0, 0).toISOString())).toBe("2026-12-16")
  })
})
