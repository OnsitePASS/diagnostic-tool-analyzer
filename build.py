# Builds the single-file index.html from modular sources.
R = lambda f: open(f).read()
t = R('template.html')
subs = [('<!--__TAB3_HTML__-->', 'tab3.html'), ('<!--__TAB4_HTML__-->', 'tab4.html'), ('/*__ENGINE__*/', 'engine.js'), ('/*__CKP_ENGINE__*/', 'ckp-engine.js'),
        ('/*__WS_ENGINE__*/', 'ws-engine.js'), ('/*__PS_ENGINE__*/', 'ps-engine.js'), ('/*__STRIP_UI__*/', 'strip-ui.js'), ('/*__RAW_SCOPE__*/', 'raw-scope.js'), ('/*__TAB2X_UI__*/', 'tab2x-ui.js'),
        ('/*__TAB4_UI__*/', 'tab4-ui.js'), ('/*__TAB3_UI__*/', 'tab3-ui.js'),
        ('<!--__TAB5_HTML__-->', 'tab5.html'), ('/*__IDS_ENGINE__*/', 'ids-engine.js'), ('/*__TAB5_UI__*/', 'tab5-ui.js'), ('/*__IDS_FORMULAS__*/', 'ids-formulas.js'), ('/*__TAB5_ENG_UI__*/', 'tab5-eng-ui.js'),
        ('<!--__TAB6_HTML__-->', 'tab6.html'), ('<!--__TAB7_HTML__-->', 'tab7.html'), ('/*__CSV_ENGINE__*/', 'csv-engine.js'), ('/*__TAB7_UI__*/', 'tab7-ui.js'), ('/*__VIN__*/', 'vin.js'), ('/*__PACKAGE__*/', 'package.js'), ('/*__KG_REF__*/', 'kg-ref.js'), ('/*__CAPBAR__*/', 'capbar.js'), ('/*__CAN_ENGINE__*/', 'can-engine.js'), ('/*__MATH_BUILDER__*/', 'math-builder.js'), ('/*__TAB6_UI__*/', 'tab6-ui.js'), ('/*__CARD_COLLAPSE__*/', 'card-collapse.js'), ('/*__DTA_ENGINE__*/', 'dta-engine.js'), ('/*__DTA_SHELL__*/', 'dta-shell.js'), ('/*__DTA_DISPLAY__*/', 'dta-display.js'), ('/*__DTA_CKP__*/', 'dta-ckp.js'), ('/*__DTA_ANIM__*/', 'dta-anim.js'), ('/*__DTA_COMPARE__*/', 'dta-compare.js'),
        # 2.5.0-pre: Ignition Analysis (page 8), Electronics Analysis (page 9), shared DSP + Spectrum cards, page wiring
        ('<!--__TAB8_HTML__-->', 'tab-ignition.html'), ('<!--__TAB9_HTML__-->', 'tab-electronics.html'), ('/*__ELEC_CSS__*/', 'elec.css'),
        ('/*__DSP__*/', 'dsp.js'), ('/*__IGN_ENGINE__*/', 'ignition-engine.js'), ('/*__SPEC__*/', 'spectrum.js'), ('/*__SPEC_UI__*/', 'spectrum-ui.js'), ('/*__IGN_UI__*/', 'ignition-ui.js'),
        ('/*__DSPX__*/', 'elec-dsp-extra.js'), ('/*__ELEC_ENGINE__*/', 'elec-engine.js'), ('/*__ELEC_SYNTH__*/', 'elec-synth.js'), ('/*__ELEC_UI__*/', 'elec-ui.js'), ('/*__DTA25__*/', 'dta25.js'), ('/*__MEM_RELEASE__*/', 'mem-release.js'), ('/*__ELEC_BUFFERS__*/', 'elec-buffers.js'), ('/*__TOPBAR_252__*/', 'topbar252.js')]
for ph, f in subs:
    assert t.count(ph) == 1, ph
    src = R(f)
    assert '</script' not in src.lower(), f + ' contains </script'
    t = t.replace(ph, src)
for ph, _ in subs: assert ph not in t, ph
import os
OUT = os.environ.get('DTA_OUT', 'index.html')  # 2.5: optional dev output path
open(OUT, 'w').write(t)
print(OUT, len(t.encode()), 'bytes')
