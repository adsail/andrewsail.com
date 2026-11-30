# andrewsail.com

Personal website built with [Hugo](https://gohugo.io/).

Special thanks to [Davide Asnaghi](https://github.com/d-asnaghi) for the great work on [hugo-theme-dimension](https://github.com/your-identity/hugo-theme-dimension/).

## Tests

The wine page (`/cellar/wines/`) has tests that load the built page in
[jsdom](https://github.com/jsdom/jsdom) and check every filter, search and sort
control against `data/cellar.json`. Needs Node 20+ and Hugo v0.151.2 extended.

```sh
npm install           # once; installs jsdom only
hugo --minify && npm test
```

Set `SITE_DIR` to test another build output, for example
`SITE_DIR=/tmp/public npm test`.
