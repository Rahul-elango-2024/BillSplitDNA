/**
 * Exact BigInt fixed-point split preview math (no JS floating-point arithmetic).
 * Mirrors backend `splitting_service.py` down to the single paisa (`0.01`).
 */

export function parseScaledDecimal(raw, maxDecimals = 2) {
  const str = String(raw ?? "").trim();
  if (!str) return { valid: false, value: 0n, reason: "Value is required" };
  if (str.startsWith("-")) return { valid: false, value: 0n, reason: "Cannot be negative" };
  const match = str.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return { valid: false, value: 0n, reason: "Invalid decimal number" };

  const intPart = match[1];
  const fracPart = match[2] || "";
  if (fracPart.length > maxDecimals) {
    return {
      valid: false,
      value: 0n,
      reason: `Cannot exceed ${maxDecimals} decimal places`,
    };
  }
  const paddedFrac = fracPart.padEnd(maxDecimals, "0");
  return { valid: true, value: BigInt(intPart + paddedFrac), reason: "" };
}

export function formatPaiseString(paiseBigInt) {
  const neg = paiseBigInt < 0n;
  const abs = neg ? -paiseBigInt : paiseBigInt;
  const intPart = abs / 100n;
  const decPart = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${intPart.toString()}.${decPart}`;
}

export function computeSplitPreview({
  method,
  totalAmountStr,
  participants, // [{ user_id, exactInput, percentageInput, sharesInput }]
}) {
  const totalParsed = parseScaledDecimal(totalAmountStr, 2);
  if (!totalParsed.valid || totalParsed.value <= 0n) {
    return {
      valid: false,
      error: "Invalid expense amount.",
      totalPaise: 0n,
      allocatedPaise: 0n,
      remainingPaise: 0n,
      remainingPctScaled: 0n,
      rows: [],
    };
  }

  const totalPaise = totalParsed.value;
  if (!participants || participants.length === 0) {
    return {
      valid: false,
      error: "Select at least one participant.",
      totalPaise,
      allocatedPaise: 0n,
      remainingPaise: totalPaise,
      remainingPctScaled: 1000000n,
      rows: [],
    };
  }

  if (method === "equal") {
    const count = BigInt(participants.length);
    const base = totalPaise / count;
    const rem = totalPaise % count;
    const rows = participants.map((p, idx) => {
      const extra = BigInt(idx) < rem ? 1n : 0n;
      const owedPaise = base + extra;
      return {
        user_id: p.user_id,
        owedPaise,
        owedStr: formatPaiseString(owedPaise),
        roundingAdjusted: extra > 0n,
      };
    });
    return {
      valid: true,
      error: "",
      totalPaise,
      allocatedPaise: totalPaise,
      remainingPaise: 0n,
      remainingPctScaled: 0n,
      rows,
    };
  }

  if (method === "exact") {
    let allocatedPaise = 0n;
    const rows = [];
    for (const p of participants) {
      const parsed = parseScaledDecimal(p.exactInput || "0", 2);
      if (!parsed.valid) {
        return {
          valid: false,
          error: parsed.reason,
          totalPaise,
          allocatedPaise: 0n,
          remainingPaise: totalPaise,
          remainingPctScaled: 0n,
          rows: [],
        };
      }
      allocatedPaise += parsed.value;
      rows.push({
        user_id: p.user_id,
        owedPaise: parsed.value,
        owedStr: formatPaiseString(parsed.value),
        roundingAdjusted: false,
      });
    }
    const remainingPaise = totalPaise - allocatedPaise;
    const valid = remainingPaise === 0n;
    return {
      valid,
      error: valid ? "" : "Exact split amounts must sum to the expense amount.",
      totalPaise,
      allocatedPaise,
      remainingPaise,
      remainingPctScaled: 0n,
      rows,
    };
  }

  if (method === "percentage") {
    const SCALE = 10000n;
    const HUNDRED_SCALED = 100n * SCALE; // 1,000,000
    let sumPct = 0n;
    const pcts = [];
    for (const p of participants) {
      const parsed = parseScaledDecimal(p.percentageInput || "0", 4);
      if (!parsed.valid || parsed.value > HUNDRED_SCALED) {
        return {
          valid: false,
          error: parsed.valid ? "Percentage cannot exceed 100%." : parsed.reason,
          totalPaise,
          allocatedPaise: 0n,
          remainingPaise: totalPaise,
          remainingPctScaled: HUNDRED_SCALED,
          rows: [],
        };
      }
      sumPct += parsed.value;
      pcts.push(parsed.value);
    }

    const floored = pcts.map((pct) => (totalPaise * pct) / HUNDRED_SCALED);
    const residuals = pcts.map((pct, i) => totalPaise * pct - floored[i] * HUNDRED_SCALED);
    const rem = Number(totalPaise - floored.reduce((a, b) => a + b, 0n));

    const finalPaise = [...floored];
    const adjusted = new Array(participants.length).fill(false);
    if (sumPct === HUNDRED_SCALED && rem > 0) {
      const order = participants
        .map((_, idx) => idx)
        .sort((a, b) => {
          if (residuals[b] > residuals[a]) return 1;
          if (residuals[b] < residuals[a]) return -1;
          return a - b;
        });
      for (let i = 0; i < rem; i += 1) {
        finalPaise[order[i]] += 1n;
        adjusted[order[i]] = true;
      }
    }

    const allocatedPaise = finalPaise.reduce((a, b) => a + b, 0n);
    const remainingPctScaled = HUNDRED_SCALED - sumPct;
    const valid = remainingPctScaled === 0n && allocatedPaise === totalPaise;

    return {
      valid,
      error: valid ? "" : "Percentages must sum to exactly 100%.",
      totalPaise,
      allocatedPaise,
      remainingPaise: totalPaise - allocatedPaise,
      remainingPctScaled,
      rows: participants.map((p, idx) => ({
        user_id: p.user_id,
        owedPaise: finalPaise[idx],
        owedStr: formatPaiseString(finalPaise[idx]),
        roundingAdjusted: adjusted[idx],
      })),
    };
  }

  if (method === "shares") {
    let totalShares = 0n;
    const sharesList = [];
    for (const p of participants) {
      const parsed = parseScaledDecimal(p.sharesInput || "0", 4);
      if (!parsed.valid || parsed.value <= 0n) {
        return {
          valid: false,
          error: parsed.valid ? "Each participant's share must be greater than zero." : parsed.reason,
          totalPaise,
          allocatedPaise: 0n,
          remainingPaise: totalPaise,
          remainingPctScaled: 0n,
          rows: [],
        };
      }
      totalShares += parsed.value;
      sharesList.push(parsed.value);
    }

    const floored = sharesList.map((s) => (totalPaise * s) / totalShares);
    const residuals = sharesList.map((s, i) => totalPaise * s - floored[i] * totalShares);
    const rem = Number(totalPaise - floored.reduce((a, b) => a + b, 0n));

    const finalPaise = [...floored];
    const adjusted = new Array(participants.length).fill(false);
    if (rem > 0) {
      const order = participants
        .map((_, idx) => idx)
        .sort((a, b) => {
          if (residuals[b] > residuals[a]) return 1;
          if (residuals[b] < residuals[a]) return -1;
          return a - b;
        });
      for (let i = 0; i < rem; i += 1) {
        finalPaise[order[i]] += 1n;
        adjusted[order[i]] = true;
      }
    }

    const allocatedPaise = finalPaise.reduce((a, b) => a + b, 0n);
    return {
      valid: allocatedPaise === totalPaise,
      error: "",
      totalPaise,
      allocatedPaise,
      remainingPaise: totalPaise - allocatedPaise,
      remainingPctScaled: 0n,
      rows: participants.map((p, idx) => ({
        user_id: p.user_id,
        owedPaise: finalPaise[idx],
        owedStr: formatPaiseString(finalPaise[idx]),
        roundingAdjusted: adjusted[idx],
      })),
    };
  }

  return {
    valid: false,
    error: "Unsupported split method.",
    totalPaise,
    allocatedPaise: 0n,
    remainingPaise: totalPaise,
    remainingPctScaled: 0n,
    rows: [],
  };
}

export function formatScaledPercent(scaledBigInt) {
  const neg = scaledBigInt < 0n;
  const abs = neg ? -scaledBigInt : scaledBigInt;
  const intPart = abs / 10000n;
  const fracRaw = (abs % 10000n).toString().padStart(4, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${intPart.toString()}${fracRaw ? `.${fracRaw}` : ""}%`;
}
