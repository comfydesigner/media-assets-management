// Mock authorship for PUBLISHED assets created by someone else. A small pool of
// teammates, assigned deterministically so the same person is stable across their
// assets. Drives the bottom-left owner avatar (the person's initial on a flat
// muted color) and the "Created by [name]" tooltip / overlay. Placeholder for
// real ownership data. (The current user's own assets show no avatar.)
const AUTHORS = ['Mei Chen', 'Jordan Lee', 'Priya Nair', 'Sam Rivera', 'Diego Torres']
const AVATAR_COLORS = ['#5b7aa8', '#5f9e78', '#b56b6b', '#c2954e', '#8a6fb0']

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0
  return h
}
function authorIndex(assetName: string): number {
  return hash(assetName) % AUTHORS.length
}

/** Mock author (teammate) for an asset — stable per asset. */
export function authorName(assetName: string): string {
  return AUTHORS[authorIndex(assetName)]!
}
/** The author's initial, for the avatar. */
export function avatarLetter(assetName: string): string {
  return authorName(assetName).charAt(0).toUpperCase()
}
/** One of the 5 muted colors — stable per author (1:1), so a teammate reads the
 *  same everywhere. */
export function avatarColor(assetName: string): string {
  return AVATAR_COLORS[authorIndex(assetName)]!
}
