export interface AutocorrectChange {
  from: string;
  to: string;
}

export interface AutocorrectResult {
  text: string;
  corrections: AutocorrectChange[];
}

export interface CompletionSuggestion {
  matchedPrefix: string;
  suffix: string;
  fullPhrase: string;
}

const PHRASE_THANK_YOU_ID = "terima kasih";

export const AUTOCORRECT_DICTIONARY: Record<string, string> = {
  terimkasih: PHRASE_THANK_YOU_ID,
  terimakasih: PHRASE_THANK_YOU_ID,
  trims: PHRASE_THANK_YOU_ID,
  silahkan: "silakan",
  konfrimasi: "konfirmasi",
  komfirmasi: "konfirmasi",
  lampirakn: "lampirkan",
  terlmpir: "terlampir",
  dokumn: "dokumen",
  dokume: "dokumen",
  jadawl: "jadwal",
  perusahan: "perusahaan",
  analisa: "analisis",
  tehnik: "teknik",
  aktifitas: "aktivitas",
  kordinasi: "koordinasi",
  sekedar: "sekadar",
  resiko: "risiko",
  sistim: "sistem",
  kwalitas: "kualitas",
  disetujuin: "disetujui",
  segeraa: "segera",
  mohonn: "mohon",
  informasinyaa: "informasinya",
  teh: "the",
  recieve: "receive",
  recieved: "received",
  seperate: "separate",
  occured: "occurred",
  definately: "definitely",
  adress: "address",
  attachmnet: "attachment",
  atachment: "attachment",
  plase: "please",
  plesae: "please",
  thansk: "thanks",
  regads: "regards",
  manger: "manager",
  shcedule: "schedule",
  meting: "meeting",
  tomorow: "tomorrow",
  avaliable: "available",
  informtaion: "information",
  managment: "management",
  calender: "calendar",
  untill: "until",
  becuase: "because",
  wiht: "with",
  fo: "of",
};

const COMPOSE_COMPLETION_PHRASES: string[] = [
  "Terima kasih atas informasinya.",
  "Terima kasih atas kerja samanya.",
  "Mohon konfirmasi ketersediaan jadwal Anda.",
  "Mohon izin menyampaikan pembaruan terkait proyek ini.",
  "Terlampir dokumen terkait untuk ditinjau lebih lanjut.",
  "Dengan hormat,",
  "Salam hangat,",
  "Berikut saya kirimkan ringkasan hasil diskusi hari ini.",
  "Rapat akan dilaksanakan sesuai undangan kalender.",
  "Silakan hubungi saya apabila ada pertanyaan lebih lanjut.",
  "Thank you for your update.",
  "Please find attached the requested document.",
  "Looking forward to your confirmation.",
  "Best regards,",
  "I will follow up with the team shortly.",
  "Let me know if you need any additional details.",
];

const REPLY_COMPLETION_PHRASES: string[] = [
  "Baik, siap dilaksanakan sesuai jadwal.",
  "Sudah kami terima dan sedang kami tindak lanjuti.",
  "Terima kasih atas pembaruannya, akan segera kami tinjau.",
  "Setuju, silakan dilanjutkan ke tahap berikutnya.",
  "Mohon maaf atas keterlambatan balasannya.",
  "Noted, thank you for the quick update.",
  "Sounds good, please proceed as planned.",
  "I have reviewed the attachment and approved it.",
  ...COMPOSE_COMPLETION_PHRASES,
];

function matchOriginalCase(original: string, replacement: string): string {
  if (original.length === 0) return replacement;
  if (
    original === original.toUpperCase() &&
    original !== original.toLowerCase()
  ) {
    return replacement.toUpperCase();
  }
  const first = original[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

export function applyAutocorrectToText(input: string): AutocorrectResult {
  if (!input) {
    return { text: "", corrections: [] };
  }

  const corrections: AutocorrectChange[] = [];

  let corrected = input.replace(/\b([A-Za-z]+)\b/g, (match) => {
    const lower = match.toLowerCase();
    const mapped = AUTOCORRECT_DICTIONARY[lower];
    if (!mapped) return match;
    const cased = matchOriginalCase(match, mapped);
    if (cased !== match) {
      corrections.push({ from: match, to: cased });
    }
    return cased;
  });

  corrected = corrected.replace(
    /([.!?]\s+)([a-z])/g,
    (_full, punct: string, letter: string) => `${punct}${letter.toUpperCase()}`,
  );

  return { text: corrected, corrections };
}

export function findAutocorrectSuggestions(input: string): AutocorrectChange[] {
  if (!input) return [];
  const seen = new Set<string>();
  const suggestions: AutocorrectChange[] = [];
  const matches = input.match(/\b[A-Za-z]+\b/g) ?? [];

  for (const word of matches) {
    const lower = word.toLowerCase();
    const mapped = AUTOCORRECT_DICTIONARY[lower];
    if (mapped && !seen.has(lower)) {
      seen.add(lower);
      suggestions.push({ from: word, to: matchOriginalCase(word, mapped) });
    }
  }
  return suggestions;
}

function stripEmailSignature(text: string): string {
  const sigMarkerIdx = text.startsWith("--\n") ? 0 : text.indexOf("\n--\n");
  const withoutSig = sigMarkerIdx >= 0 ? text.slice(0, sigMarkerIdx) : text;
  let end = withoutSig.length;
  while (end > 0 && withoutSig[end - 1] === "\n") {
    end -= 1;
  }
  return withoutSig.slice(0, end);
}

function extractTrailingClause(lastLine: string): string {
  let start = 0;
  for (let i = 0; i < lastLine.length; i += 1) {
    const ch = lastLine[i];
    if (
      (ch === "." || ch === "!" || ch === "?") &&
      /\s/.test(lastLine[i + 1] ?? "")
    ) {
      start = i + 2;
    }
  }
  return lastLine.slice(start).trimStart();
}

export function getInlineCompletion(
  text: string,
  mode: "compose" | "reply" = "compose",
): CompletionSuggestion | null {
  if (!text) return null;

  const mainBody = stripEmailSignature(text);
  const lines = mainBody.split("\n");
  const lastLine = lines[lines.length - 1] ?? "";
  const activeClause = extractTrailingClause(lastLine);

  if (activeClause.length < 3 || activeClause.length > 60) {
    return null;
  }

  const normalizedClause = activeClause.toLowerCase();
  const candidates =
    mode === "reply" ? REPLY_COMPLETION_PHRASES : COMPOSE_COMPLETION_PHRASES;

  for (const phrase of candidates) {
    const lowerPhrase = phrase.toLowerCase();
    if (
      lowerPhrase.startsWith(normalizedClause) &&
      phrase.length > activeClause.length + 2
    ) {
      return {
        matchedPrefix: activeClause,
        suffix: phrase.slice(activeClause.length),
        fullPhrase: phrase,
      };
    }
  }

  return null;
}
