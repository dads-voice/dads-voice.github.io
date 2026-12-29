# Found My Voice

A free talking keyboard for people whose voice has become hard to hear. Made for a dad with Parkinson's, shared for anyone it can help.

It is one page that runs in the browser, works offline after the first visit, and keeps everything on the device. `guide.html` explains how to set it up, including the optional help alerts.

Found My Voice is not a medical device or an emergency service, and it comes with no guarantee.

## Files

- `index.html`: the whole app
- `lm.json`: word suggestions, built by `tools/build_lm.py` from `tools/corpus.txt`
- `stories.json`: the My story questions, built by `tools/build_stories.py` from `tools/stories.txt`
- `sw.js`: lets it open without internet
- `version.json`: raise this together with `BUILD` in `index.html`, and open copies update themselves

The spelling list comes from [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave, made from OpenSubtitles (CC BY-SA 4.0).
