// The flag files name their country: the picture has an id like "flag-icons-ph", and its parts have names like "ph-a".
// Anyone could read them in the network tools of the browser before answering, so they are taken out of the pictures that
// the server sends. The look of the flag does not change.
export function withoutCountry(svg: string, code: string): string {
  let sent = svg.replace(` id="flag-icons-${code}"`, '');
  // The names of the parts and the places that use them: id="ph-a", href="#ph-a", url(#ph-a), .bo-fil1, class="bo-fil1 bo-str2"
  for (const before of ['"', '#', '.', ' ']) sent = sent.split(`${before}${code}-`).join(`${before}part-`);
  return sent;
}
