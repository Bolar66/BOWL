// The rules of the flag quiz for the pause menu
export default function FlagRules() {
  return (
    <ul className="flag-rules">
      <li><b>Pisteet:</b> oikeasta 100 ja nopeudesta enintään 50 lisää. Lähes oikein kirjoitettu nimi antaa puolet.</li>
      <li><b>Putki:</b> kolmannesta peräkkäisestä oikeasta alkaen +10, +20… (enintään +50).</li>
      <li><b>Kirjoitus:</b> suomen- ja englanninkieliset nimet, lyhenteet ja tutut vaihtoehdot kelpaavat (Hollanti, USA). Ääkköset ja välimerkit saavat puuttua.</li>
      <li><b>Vinkit:</b> 50/50 poistaa kaksi väärää vaihtoehtoa, alkukirjain näyttää nimen pituuden.</li>
      <li><b>Tauko:</b> aika pysähtyy kaikilta, ja peli jatkuu kun kaikki ovat valmiita.</li>
    </ul>
  );
}
