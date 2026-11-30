# Nasazení podpory

Frontend odpovídá vyhledáním odpovídající sekce v `docs/podpora.md`. Nepoužívá
OpenAI API ani Render, takže pro tento režim není potřeba API klíč ani backend.

1. Nahraj na GitHub soubory `index.html`, `script.js`, `style.css` a
   `docs/podpora.md`.
2. V nastavení repozitáře zapni GitHub Pages a vyber větev/složku, ve které
   leží `index.html`.
3. Otevři publikovanou stránku. Při dotazu se zobrazí odpovídající část
   dokumentace. Když se soubor nenačte, ověř, že `docs/podpora.md` je v téže
   publikované větvi.

Vyhledávání porovnává slova s nadpisy a textem sekcí; není to generativní AI.
Při neznámém chybovém kódu odpověď nevymýšlí a sdělí, že kód v dokumentaci
nenašlo.
