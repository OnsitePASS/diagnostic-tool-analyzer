# DTA 2.5.1 — Ford IDS engine-calculation presets: formulas and sources

Code: `/workspace/in-cylinder-reader/ids-formulas.js` (window.IDSF). UI: `tab5-eng-ui.js`. Unit tests: `tests/test_ids_formulas.js` (30 checks, hand-worked values in the comments).
Everything is converted to SI first (MAF kg/s, BARO Pa, T K, displacement m³). Manual values are constants for the whole recording.
Bosch / ICE handbooks are deliberately **not** cited (standing rule). Each formula below was checked against at least two independent sources, opened Dec 7 2026.

| # | Preset | Formula used | Sources (checked) |
|---|---|---|---|
| 0 | Air density | ρ = BARO / (R·T), R = 287.05 J/(kg·K) | Kirkpatrick eq. 1.20 (R = 0.287 kJ/kg·K; 1.184 kg/m³ at 298 K, 101.3 kPa) [K]; USC AME 436 L6 (ρ = P_amb / R·T_amb) [U] |
| 1 | Volumetric Efficiency (%) | VE = MAF·120 / (ρ·Disp·RPM) ·100 (= 2·ṁ / (ρ·Vd·N), N in rev/s) | Kirkpatrick eq. 1.19 [K]; BUET ME417 (ambient vs manifold density) [B]; USC AME 436 L6 [U]; LibreTexts 3.2 [L]; Heywood §2.10 (textbook, same equation) |
| 2 | Calculated Load (J1979 PID $04) | LOAD_PCT = MAF / (Peak_WOT@STP · (BARO/101.325 kPa) · √(298 / (AAT°C + 273))) ·100. Peak airflow: manual number, highest MAF in the recording (labelled), or estimated 1.184 g/L·Disp·RPM/120 (labelled "assumes 100 % VE") | SAE J1979 PID $04 text as reproduced in MOTOR Dec 2015 [M] and the autonerdz J1979 extract [A]; Mechanics SE quoting J1979 2014-08 [S] |
| 3 | Load Percent (uncorrected) | Load % = MAF / Peak_WOT ·100 — the original OBD definition "current airflow / peak airflow" without the J1979 temperature correction. Differs from Calculated Load: no BARO/temperature correction. Differs from Absolute Load: share of a peak airflow, not air per stroke vs cylinder size. With the "from engine size" peak it equals Absolute Load (noted in the UI). | J1979 load definition / previous OBD CLV definition [A]; GAINS glossary [G] |
| 4 | Absolute Load (J1979 PID $43) | air/stroke (g) = MAF (g/s) / (RPM/60 · cyl/2); LOAD_ABS = air/stroke / (1.184 g/L · Disp/cyl) ·100 | SAE J1979 PID $43 in MOTOR [M]; autonerdz extract [A]; Mechanics SE [S] |
| 5 | Single Cylinder Fill (mg/stroke) | MAF / (RPM/120 · cyl) · 1000 | J1979 $43 derivation of air mass per intake stroke [M][A]; Kirkpatrick (N/2 cycles per second) [K] |
| 6 | Fuel Flow Rate | Fuel g/s = MAF / (AFR_stoich · λ); L/h = g/s · 3600 / (ρ_fuel kg/L · 1000); gal/h = L/h / 3.785411784 | AFR & stoich values: HP Academy AFR cheat sheet (gasoline 14.7, E85 9.8, diesel 14.5) [H]; λ = AFR / AFR_stoich, J1979 PID $44 commanded equivalence ratio [S]; NIST gallon [N] |
| 7 | Fuel Injection per Cylinder (mg/stroke) | Fuel g/s / (RPM/120 · cyl) · 1000 / injectors per cylinder | same as 5 and 6 |

Defaults (always shown as **assumed** in the UI and editable): BARO 101.3 kPa, temperature 25 °C (J1979 STP), λ 1.00, gasoline AFR 14.7 / 0.739 kg/L, E85 9.8 / 0.78 kg/L, diesel 14.5 / 0.832 kg/L, 1 injector per cylinder.
Fuel densities are typical values inside the standard ranges: EN 228 gasoline 0.720–0.775 kg/L at 15 °C, EN 590 diesel 0.820–0.845 kg/L at 15 °C; E85 ≈ 0.85·0.789 (ethanol) + 0.15·0.74 ≈ 0.78 kg/L (blend arithmetic, approximate). They only affect the L/h and gal/h outputs.
Engine size and number of cylinders are always typed (prefilled from the vehicle record, the VIN decode, or the "~6.2L~" token in the IDS file name — the source is shown next to the box). VIN decode gives engine size only; cylinder count is prefilled only from the shared vehicle record (CKP page), otherwise typed.

## Source list
- [M] MOTOR magazine, Driveability Corner, Dec 2015 — reproduces SAE J1979 PID $43 definition and derivation. https://www.motor.com/wp-content/uploads/2015/12/122015-4.pdf
- [A] "Calculated Load and Absolute Load Calculations / Definition" (SAE J1979 PID $04 and $43 text). https://yabb.autonerdz.com/yabbfiles/Attachments/Calculated_Load_and_Absolute_Load_Calculations.pdf
- [S] Mechanics Stack Exchange #17537, accepted answer quoting SAE J1979 / ISO 15031-5 (2014-08-11). https://mechanics.stackexchange.com/questions/17537/how-is-engine-load-determined
- [G] GAINS glossary, Engine load (PID 04 vs PID 43). https://gainsecu.com/learn/glossary/engine-load
- [K] A. T. Kirkpatrick, Internal Combustion Engines: Applied Thermosciences, 4th ed., Wiley 2021, ch. 1 excerpt, eq. 1.19–1.20. https://catalogimages.wiley.com/images/db/pdf/9781119454502.excerpt.pdf
- [B] M. Z. Haq, ME 417 Volumetric Efficiency of Engines, BUET. http://zahurul.buet.ac.bd/ME417/ME417_VolumetricEfficiency.pdf
- [U] P. Ronney, AME 436 Lecture 6, USC. http://ronney.usc.edu/AME436/Lecture6/AME436-S19-lecture6.pdf
- [L] Engineering LibreTexts, 3.2 Volumetric Efficiency. https://eng.libretexts.org/Bookshelves/Aerospace_Engineering/Aircraft_Engine%3A_Design_and_Analysis/03%3A_Aircraft_Engines-_Reciprocating_Engine/3.03%3A_Volumetric_Efficiency
- [H] HP Academy, Understanding AFR cheat sheet (stoich 14.7 / 9.8 / 14.5). https://www.hpacademy.com/assets/868062a7b0/HPA-Understanding-AFR-Cheat-Sheet.pdf
- [N] NIST Handbook 44 / SP 811: 1 US gallon = 3.785411784 L.
- J. B. Heywood, Internal Combustion Engine Fundamentals (textbook; §2.10 volumetric efficiency) — cited as the standard reference, not opened online.

## Hand-check (case A: MAF 20 g/s, 2000 rpm, 100 kPa, 25 °C, 6.2 L V8)
ρ = 100000/(287.05·298.15) = 1.16844 kg/m³ · VE = 2.4/(1.16844·0.0062·2000)·100 = **16.565 %** · air/stroke = 20/133.33 = **150 mg** · ABS = 0.150/(1.184·0.775)·100 = **16.347 %** · CALC (peak 200 g/s) = 20/(200·0.98692)·100 = **10.133 %** · Fuel = 20/14.7 = **1.3605 g/s = 6.628 L/h = 1.751 gal/h** · Fuel/cyl = **10.204 mg/stroke**.
