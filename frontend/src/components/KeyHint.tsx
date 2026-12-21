// Näppäinvihje painikkeen kulmassa. Näkyy vain laitteilla, joissa on hiiri tai kosketuslevy
// (CSS: pointer: fine), joten puhelimen ulkoasu pysyy ennallaan. Ruudunlukijalle näppäin
// kerrotaan painikkeen aria-keyshortcuts-attribuutilla, joten vihje itse on piilotettu siltä.
export default function KeyHint({ k }: { k: number }) {
  return <kbd className="key-hint" aria-hidden="true">{k}</kbd>;
}
