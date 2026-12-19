// Each answer of a web AI is one request that stays open while it writes. Only its address is looked at, never the content.
// shortcut: these addresses belong to the sites and may change without notice; then the pet just stops reacting to that one.
const ANSWER = /\/(conversation|completion|retry_completion|StreamGenerate)$/; // ChatGPT · Claude · Claude · Gemini
const filter = { urls: ['https://chatgpt.com/*', 'https://gemini.google.com/*', 'https://claude.ai/*'], types: ['xmlhttprequest'] };

const send = (hook_event_name) => fetch('http://127.0.0.1:47821/event', { method: 'POST', body: JSON.stringify({ hook_event_name }) }).catch(() => {}); // the pet may be closed
const tell = (name) => (d) => { if (d.method === 'POST' && ANSWER.test(new URL(d.url).pathname)) send(name); };

chrome.runtime.onInstalled.addListener(() => send('WebConnected'));
chrome.webRequest.onBeforeRequest.addListener(tell('UserPromptSubmit'), filter);
chrome.webRequest.onCompleted.addListener(tell('Stop'), filter);
chrome.webRequest.onErrorOccurred.addListener(tell('Interrupt'), filter); // the user stopped it
