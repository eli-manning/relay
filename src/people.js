// The stable ids are shared by setup, saved sessions and the paired board.
export const PEOPLE = [
  ['owen', 'Owen', 'm', 'sdk'],
  ['ada', 'Ada', 'f', 'ada'],
  ['taro', 'Taro', 'm', 'taro'],
  ['alex', 'Alex', 'f', 'sample'],
  ['lena', 'Lena', 'f', 'avaturn'],
]
export const personId = (id) => PEOPLE.find((p) => p[0] === id)?.[0] || 'owen'
export const portraitURL = (id) => '/cast/thumbs/' + personId(id) + '.jpg'
export const voices = {
  chat: ['Spruce', 'Juniper', 'Cove', 'Maple', 'Sol', 'Arbor', 'Breeze', 'Ember', 'Vale'],
  claude: ['Mellow', 'Rounded', 'Buttery', 'Airy', 'Glassy'],
  gemini: ['Arlo', 'Fola', 'Finn', 'Cleo', 'Lora', 'Gero', 'Neno', 'Olin', 'Tari'],
}
const defaults = {
  owen: { chat: 'Spruce', claude: 'Mellow', gemini: 'Arlo' },
  ada: { chat: 'Juniper', claude: 'Rounded', gemini: 'Fola' },
  taro: { chat: 'Cove', claude: 'Buttery', gemini: 'Finn' },
  alex: { chat: 'Maple', claude: 'Airy', gemini: 'Cleo' },
  lena: { chat: 'Sol', claude: 'Glassy', gemini: 'Lora' },
}
export function voiceFor(settings, provider, id) {
  const options = voices[provider] || voices.chat
  const value = settings.voicePairs?.[provider]?.[id]
  return options.includes(value) ? value : defaults[personId(id)][provider] || options[0]
}
