const RULES = [
  {
    id: "ALG-001",
    title: "Missing sender authorization check",
    severity: "high",
    regex: /Txn\.sender\(\)(?!\s*==)|Gtxn\[[^\]]+\]\.sender\(\)(?!\s*==)/,
    recommendation: "Add explicit sender/admin authorization checks before state changes.",
  },
  {
    id: "ALG-002",
    title: "No rekey protection",
    severity: "critical",
    regex: /Txn\.|Gtxn\[/,
    guardRegex: /rekey_to\(\)\s*==\s*Global\.zero_address\(\)/,
    recommendation: "Validate `rekey_to()` is zero address for payment/app-call paths.",
  },
  {
    id: "ALG-003",
    title: "No close remainder protection",
    severity: "high",
    regex: /TxnType\.Payment|makePaymentTxn|Payment/,
    guardRegex: /close_remainder_to\(\)\s*==\s*Global\.zero_address\(\)/,
    recommendation: "Block close remainder operations unless explicitly intended.",
  },
  {
    id: "ALG-004",
    title: "Possible wide-open NoOp routing",
    severity: "medium",
    regex: /OnComplete\.NoOp|NoOp/,
    guardRegex: /method\s*==\s*Bytes\(|Cond\(/,
    recommendation: "Gate NoOp handlers through explicit method routing with strict arg checks.",
  },
  {
    id: "ALG-005",
    title: "No application args length checks",
    severity: "medium",
    regex: /application_args/,
    guardRegex: /Len\(Txn\.application_args\)|Txn\.num_app_args\(\)/,
    recommendation: "Assert expected argument count before reading `application_args[i]`.",
  },
];

export function shouldInclude(rule, scanType) {
  if (scanType === "all") return true;
  if (scanType === "access") return ["ALG-001", "ALG-004", "ALG-005"].includes(rule.id);
  if (scanType === "reentrancy") return ["ALG-004"].includes(rule.id);
  if (scanType === "overflow") return false;
  if (scanType === "timestamp") return false;
  if (scanType === "unchecked") return ["ALG-005"].includes(rule.id);
  if (scanType === "gas") return ["ALG-004", "ALG-005"].includes(rule.id);
  return true;
}

export function scanSource(code, scanType = "all") {
  const findings = [];

  for (const rule of RULES) {
    if (!shouldInclude(rule, scanType)) continue;
    if (!rule.regex.test(code)) continue;
    if (rule.guardRegex && rule.guardRegex.test(code)) continue;

    findings.push({
      id: rule.id,
      title: rule.title,
      severity: rule.severity,
      recommendation: rule.recommendation,
    });
  }

  const summary = findings.reduce(
    (acc, f) => {
      acc[f.severity] += 1;
      return acc;
    },
    { findings: findings.length, critical: 0, high: 0, medium: 0, low: 0 }
  );

  return {
    scannedAt: new Date().toISOString(),
    summary,
    findings,
  };
}
