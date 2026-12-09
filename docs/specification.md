# VolleyLab — specifikáció (végleges)

Röplabda mérkőzés- és taktikai elemző webalkalmazás. A Moodle-be beadott specifikáció, kiegészítve a később kiadott változtatási igénnyel (lent).

## Cél

Webes röplabdaedzői segédalkalmazás két, egymástól elkülönülő fő funkcióval: a mérkőzésekhez kapcsolódó statisztikák rögzítése és elemzése, valamint taktikai szimulátor. A felhasználó saját csapatokat, játékosokat és mérkőzéseket kezelhet, taktikai szekvenciákat készíthet és menthet.

## Szerepkörök

- **Felhasználó / edző:** saját csapatok és játékosok kezelése, mérkőzések rögzítése és visszanézése, statisztikák vezetése, taktikai szekvenciák létrehozása és futtatása.
- **Rendszer:** a rögzített eseményekből automatikusan számítja a mérkőzés- és összesített játékosstatisztikákat, és ellenőrzi a taktikai szekvenciák érvényességét.

## Forgatókönyvek

- **Mérkőzés:** két csapat kiválasztása, kezdő felállás és szettek. A játékosok labdaérintései és eredményük (nyitás, fogadás, feladás, támadás, blokk, ász, hiba) rögzíthetők; a rendszer aktuális és mérkőzés utáni, valamint korábbi mérkőzésekből összesített játékosstatisztikát számít.
- **Taktika:** kiinduló állapot és játékospozíciók a pályán, majd egymást követő műveletek (mozgás, labdaérintés, feladás, támadás, ellenfél blokkja). A taktika animációként lejátszható és módosítható. A taktika a felhasználóé, nem csapathoz kötött, így megfelelő összetételű másik csapattal is újrahasználható.

## Elfogadási feltételek

1. A felhasználó létrehozhat csapatot és legalább hat játékost rendelhet hozzá, mezszám és szerepkör megadásával.
2. A felhasználó mérkőzést hozhat létre két különböző csapat között, kezdő felállást és aktuális szettet állíthat be, majd elmentheti és később megnyithatja.
3. Rögzíthető egy játékos labdaérintése és eredménye; a rendszer frissíti az aktuális mérkőzés statisztikáit, lezáráskor az összesített statisztikákat.
4. A rendszer hibás bemenetként elutasítja az érvénytelen kezdő felállást (pl. ugyanaz a játékos két pozícióban, vagy nincs hat pályán lévő játékos).
5. A taktikai szimulátorban 5-1, 6-2, 4-2 felállásból kiinduló szituáció hozható létre, megadhatók a saját és ellenfél pozíciók, majd egymást követő mozgások és labdás műveletek.
6. Lejátszáskor a rendszer animálja a játékosok mozgását és a labda útját, és megjeleníti az ellenfél blokkpozícióját.
7. Nem menthető / nem játszható le olyan taktika, amelyben nem létező játékos szerepel, a játékos a pályán kívülre mozog, vagy egy szükséges szerepkör nincs betöltve.
8. A mentett taktika másik, megfelelő csapathoz rendelve újrahasználható; nem megfelelő összetételnél a rendszer jelzi, mely feltétel nem teljesül.

Az ellenőrzések hozzárendelése: [README – Elfogadási feltételek ↔ ellenőrzés](../README.md#elfogadási-feltételek--ellenőrzés).

## Bizonytalanságok és választott értelmezés

- **Fizika:** a szimulátor nem modellez fizikát vagy mérkőzéskimenetelt; a mozgás előre megadott pozíciók és időtartamok alapján történik.
- **Statisztika forrása:** csak a részletes események tárolódnak, minden összesítés ezekből számolódik. A szettállás kézzel rögzített, nem az eseményekből számolt.
- **Taktika és csapat:** a taktika slotokra (pl. `MIDDLE_1`) hivatkozik, nem játékosra; az alkalmasságot a szükséges szerepkörök és létszám alapján ellenőrizzük.
- **Csapatok:** minden user olvashatja és meccsen használhatja; módosítani csak a tulajdonos tudja.

## Változtatási igény (végleges verzió)

**Új szabály:** bármely bejelentkezett felhasználó **olvashatja** a mérkőzéseket (lista, eredmény, felállás, események, statisztika); **módosítani** (felállás, szett, esemény, státusz) továbbra is csak a tulajdonos tud. A korábban rögzített adatok változatlanul megmaradnak.

Érintett feltételek: AF2, AF3 (olvasás más usernek is). Megvalósítás és regressziós tesztek: [README – Változtatási igény](../README.md#változtatási-igény-első--végleges).
