// Names of the libraries' foods and exercises in the user's language, shared by the read tools and
// the recipes they read.

/** Each thing's name in `language`, or in English, which every library name has. */
export function inLanguage(
  rows: { id: string; language: string; name: string }[],
  language: string,
): Map<string, string> {
  const names = new Map<string, string>();
  for (const row of rows) {
    if (row.language === language || !names.has(row.id)) names.set(row.id, row.name);
  }
  return names;
}
