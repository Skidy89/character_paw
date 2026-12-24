# @skidy89/character_ai

a simple character ai for bun AOT

[![AI-DECLARATION: assist](https://img.shields.io/badge/䷼%20AI--DECLARATION-assist-fef9c3?labelColor=fef9c3)](https://ai-declaration.md)

this module is only for the basic stuff of [Character ai](https://character.ai/)

you can **Send Messages**, **Fetch Characters** and **Search Characters**

you need your [Token](https://github.com/Skidy89/node_characterai-2.0#getting-your-web-next-token) and your [Web Next Token](https://github.com/Skidy89/node_characterai-2.0#getting-your-web-next-token)

## Example

```ts
const client = new CharacterAI({
  authToken: TOKEN, // TOKEN xxxxx;
  webNextToken: WEB_NEXT_TOKEN, // web-next-auth=xxxxx;
});

await client.authenticate();

const d = await client.fetchCharacter(
  "blablablablalbalba", // your character id
);
const msg = await d.DM();
const text = await msg?.sendMessage("hello!");
// should return text or undefined
```
