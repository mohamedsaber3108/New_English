# C1: sound-by-sound pronunciation scoring (proposal, nothing built)

**Status: proposal for the owner. No code is written until the owner says yes.** Today the site (a) lists the words the browser's speech recognition heard, (b) names the swapped sound in the 22 practice sentences (the learner said "tink" for "think"), and (c) shows IPA. It cannot say, from the recording, which sound in a word was wrong. This document says how that could be done, what it costs, and what to expect.

## What "sound-by-sound" needs

A model that turns the learner's recording into the sounds actually said (phonemes), and a comparison with the sounds the target sentence should have. The differences are the feedback ("your /θ/ in *think* sounded like /t/"). Two ways to get the sounds:

- a **phoneme recognizer** (speech to phonemes, then align with the expected phonemes), or
- **goodness of pronunciation (GOP)**: score each expected phoneme against the audio with a forced alignment.

## Options

| | A. Phoneme model in the browser | B. Phoneme model on our server | C. Cloud assessment service | D. Keep today's method |
|---|---|---|---|---|
| What | A small wav2vec2-style phoneme model run with ONNX in a Web Worker | The same family of model on a CPU server next to the site | A paid pronunciation-assessment API (scores per phoneme) | Browser speech recognition plus the swapped-sound lists |
| Download or hosting | Learner downloads the model once (size below) and the browser keeps it | One service on a server with room for a 1.3 GB model (about 4 GB of memory in practice; to be checked) | Nothing to host | Nothing |
| Audio leaves the device | **No** | **Yes** (uploaded to our server) | **Yes** (to the provider) | Chrome sends it to Google's speech service when the learner presses the button (already disclosed) |
| Cost | None per use | Server (see below) | Per minute of audio, set by the provider; needs a spend limit | None |
| Works on a weak phone | Risky: model run time on a low-end phone is unknown | Yes (work is on the server) | Yes | Yes |
| Offline | Yes after the first download | No | No | No |
| Privacy text change | None (audio stays on the device) | Yes (new sentence about uploads and retention) | Yes (names the provider) | None |

### Sizes we checked (public model pages, December 2026)

- `facebook/wav2vec2-lv-60-espeak-cv-ft`: a multilingual **phoneme** recognizer (espeak phonemes, Apache-2.0). Weights file **1.26 GB** (PyTorch). Too large for a browser as it is.
- `Xenova/wav2vec2-base-960h` (a base-size model, English **letters** not phonemes) in ONNX: **95 MB** with int8 quantization, 66 MB with q4f16, 378 MB at full precision. This shows what a base-size model costs in a browser. A base-size **phoneme** model would be about the same size; we did not find a ready ONNX build of one, so for option A we would convert and quantize one ourselves and test it.

## What accuracy to expect (hypothesis, to be measured, not promised)

Published work on mispronunciation detection with wav2vec2-style models (for example on the L2-ARCTIC set of non-native English) reports a detection F1 of roughly 0.55 to 0.65. In plain words: it finds most real errors but also flags some correct sounds, and it is weaker on small differences (long and short vowels) than on clear swaps (/θ/ to /t/, /v/ to /f/, /p/ to /b/). A base-size model quantized for the browser will be somewhat worse than the large one. **We would not show a number or a grade.** We would show the one or two sounds most likely wrong, and only when the model is confident, which keeps false alarms low.

## Recommendation

1. **Prototype option A** (browser) behind a flag that is off by default, for the 22 sentences we already have IPA for. Reason: no audio leaves the device, no new privacy text, no recurring cost, and the learner downloads once.
2. **Measure before any launch** with 10 to 20 volunteer learners saying the 22 sentences, and one teacher marking each sentence (which sounds were wrong). Pass line: the model agrees with the teacher on at least 70% of marked errors, and flags a correct sound in less than 20% of clean sentences. If it fails, fall back to option B (server) with the privacy text, or stay on D.
3. **Ship in this order:** a hidden test page for staff, then the flag for a small group of learners, then everyone.

## What the owner decides

- **Yes or no** to the prototype (about two working weeks of build and test; no cost to the owner except the time to organise 10 to 20 volunteers and one teacher).
- If the prototype passes: whether a 60 to 100 MB download on first use is acceptable (show it on Wi-Fi only?).
- If the prototype fails and option B is wanted: the server size and the new privacy sentence (this is the owner's text).
- Option C is not recommended now: it sends every recording to a third party and has a running cost.

## Where it would run and how it would be wired (for option A)

- Model files served from this site (`/models/…`, kept in a separate browser cache that sign-out does not clear because it holds no learner data (the service worker is another agent's file, so that change would be requested from them)).
- A Web Worker loads the model, decodes the recording to 16 kHz mono, and returns phonemes with timings. No network call after the first download.
- The result goes to the existing weak-sounds history (`/api/platform/me/sounds`), which already stores which sounds a learner swapped, so the weekly "sounds to practise" list gets better with no server change.
- A flag `VITE_SOUND_SCORING=true` at build time; without it none of the code or the model ships.

## Risks

- A low-end phone may take several seconds per sentence or run out of memory: the prototype measures this on three real devices and the feature switches itself off on a device that is too slow.
- Accents: the model was trained on many accents but Egyptian learners' typical patterns (/p/ and /b/, /v/ and /f/, short vowels) must be in the test set.
- Wrong feedback is worse than none: confidence thresholds are set from the volunteer test, not guessed.
