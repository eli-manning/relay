// Several places on one job, and whole-day dates.
import assert from 'node:assert/strict'
import { parseLocations, setLocations, fixLocations, locationText } from '../src/ui/locations.js'
import { daysTo, isoDay, inDays } from '../src/ui/dates.js'
import { city, place } from '../src/places.mjs'
const same = (text, list) => assert.deepEqual(parseLocations(text), list, text)
same('New York, Seattle or Remote', ['New York', 'Seattle', 'Remote'])
same('Austin, TX', ['Austin, TX']); same('Cambridge, MA, USA', ['Cambridge, MA, USA']); same('London, UK / Paris, France', ['London, UK', 'Paris, France'])
same('SF, NYC, LA', ['SF', 'NYC', 'LA']); same('Washington, DC and New York, NY', ['Washington, DC', 'New York, NY']); same('New Orleans, LA', ['New Orleans, LA'])
same('Toronto, Ontario; Remote', ['Toronto, Ontario', 'Remote']); same('Seattle, seattle', ['Seattle']); same('', []); same('Remote, US', ['Remote, US'])
const p = { location: 'Austin, TX or Remote' }; fixLocations(p); assert.deepEqual([p.location, p.locations], ['Austin, TX', ['Austin, TX', 'Remote']])
p.location = 'Boston'; fixLocations(p); assert.deepEqual(p.locations, ['Boston'])                     // changed by a tool that only knows `location`
setLocations(p, ['Cambridge, MA', 'Remote', 'NYC']); fixLocations(p); assert.equal(p.locations.length, 3); assert.equal(locationText(p), 'Cambridge, MA and 2 more')
assert.equal(city('Remote'), null); assert.equal((await place('/nowhere', { location: 'Remote, US' })).remote, true); assert.equal(city('Cambridge, MA').label, 'Boston'); assert.equal(city('Seattle, WA').label, 'Seattle')
assert.equal(daysTo(isoDay()), 0); const t = new Date(); t.setDate(t.getDate() + 1); assert.equal(daysTo(isoDay(t)), 1); assert.equal(daysTo(''), null); assert.equal(inDays(1), 'tomorrow')
console.log('PLACES PASS')
