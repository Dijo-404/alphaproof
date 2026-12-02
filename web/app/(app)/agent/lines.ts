export type Item = { k: string; v: string } | { note: string } | { refused: string } | { accept: true };

const pair = (p: string) => p.match(/^([A-Za-z][A-Za-z ]*?) (-?\d.*|off|[A-Z]{2,})$/);

export function lines(text: string): Item[] {
  const refused = text.match(/^(.*?):?\s*REFUSED: ([^:]+): (.*)$/);
  if (refused) return [...(refused[1] ? [{ note: refused[1] }] : []), { refused: refused[2] }, { note: refused[3] }];
  const accept = text.match(/^(.*): would ACCEPT, nothing sent\.$/);
  if (accept) return [{ note: accept[1] }, { accept: true }, { note: "Nothing sent." }];
  return text.split(/(?<=\.)\s+/).flatMap((s): Item[] => {
    const parts = s.replace(/\.$/, "").split(/,\s+(?![^()]*\))/);
    const found = parts.map(pair);
    if (!found.some(Boolean)) return [{ note: s }];
    return parts.map((p, i) => {
      const m = found[i];
      return m ? { k: m[1], v: m[2] } : { note: p };
    });
  });
}
