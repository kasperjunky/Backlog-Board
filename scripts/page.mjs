// Shared by the test runners: where the repository is, and the two shapes a
// published board can take.
//
// board.html is a complete page (doctype, charset, viewport and its own base
// reset), so it is published exactly as it is — there is no build step. A
// publishing tool may still put the page inside a skeleton of its own: it did
// so for every page once, and still does when the page it replaces was wrapped.
// Browsers ignore the inner doctype, and the board has to work the same either
// way, so the board tests run on both shapes.
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// The skeleton a publishing tool wraps a page in, as claude.ai wrote it on
// 2026-12-04. Only its shape matters here: a doctype, a head, and an open body.
const TOOL_SKELETON_OPEN =
  '<!doctype html><html><head><meta charset=utf8><meta name=viewport ' +
  'content="width=device-width,initial-scale=1,viewport-fit=cover"><style>' +
  ':root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);' +
  'padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}' +
  'body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}' +
  'img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>\n'

// A test page for each shape: the board with `before` (a script the board
// needs in place first) and `after` (the tests) added around it.
export const SHAPES = {
  // The file as published. `before` goes after the board's own doctype and
  // metas, so the page stays what a browser would load: a script ahead of the
  // doctype would put the whole page in quirks mode.
  'published as it is': (board, before, after) => {
    const at = board.indexOf('<title>')
    if (at < 0 || !/^<!doctype html>/i.test(board)) throw new Error('board.html must start with a doctype and have a <title>')
    return board.slice(0, at) + before + '\n' + board.slice(at) + '\n' + after + '\n'
  },
  // The same file inside a publishing tool's skeleton.
  'wrapped by a publishing tool': (board, before, after) =>
    TOOL_SKELETON_OPEN + before + '\n' + board + '\n' + after + '\n</body></html>',
}
