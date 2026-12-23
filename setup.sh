F="inter roboto open-sans lato montserrat poppins oswald raleway nunito merriweather playfair-display bebas-neue anton lobster pacifico arimo tinos cousine carlito gelasio source-sans-3 work-sans dm-sans rubik ubuntu pt-sans pt-serif lora libre-baskerville eb-garamond bitter roboto-condensed roboto-slab roboto-mono fira-sans noto-sans archivo-black league-spartan barlow quicksand"
npm i --cache ./.npmcache --no-audit --no-fund tesseract.js @tesseract.js-data/eng $(for f in $F; do echo @fontsource/$f; done) 2>&1 | tail -4
for f in $F; do for w in 400 700; do for s in normal italic; do cp node_modules/@fontsource/$f/files/$f-latin-$w-$s.woff2 public/fonts/ 2>/dev/null; done; done; done
cp node_modules/tesseract.js/dist/{tesseract.min.js,worker.min.js} public/vendor/; cp node_modules/tesseract.js-core/*lstm*.wasm.js public/vendor/
cp node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz public/vendor/
(cd public/fonts; ls *.woff2 | sed 's/.*/"&"/' | paste -sd, | sed 's/.*/window.FONT_FILES=[&];/' > ../fonts.js)
ls -la public/vendor; ls public/fonts | wc -l; du -sh public
