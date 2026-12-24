#!/usr/bin/env node
// The config a release build lays over tauri.conf.json: a stable build reads the stable feed.
//   node scripts/release/overlay.mjs <beta|stable>
import { pathToFileURL } from 'node:url'
import { FEED } from './guard.mjs'

export function overlay(channel) {
    if (channel !== 'beta' && channel !== 'stable') throw new Error(`no channel "${channel}"`)
    return { plugins: { updater: { endpoints: [FEED(channel)] } } }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
    console.log(JSON.stringify(overlay(process.argv[2])))
