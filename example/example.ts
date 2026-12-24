import { CharacterAI } from "../src";
import { isNullish } from "../src/utils/utils";

const { TOKEN, WEB_NEXT_TOKEN } = process.env;
if (
  isNullish(TOKEN) ||
  TOKEN.trim() === "" ||
  isNullish(WEB_NEXT_TOKEN) ||
  WEB_NEXT_TOKEN.trim() === ""
) {
  throw new Error("Missing TOKEN or WEB_NEXT_TOKEN in environment variables");
}

const client = new CharacterAI({
  authToken: TOKEN,
  webNextToken: WEB_NEXT_TOKEN,
});

await client.authenticate();

const d = await client.fetchCharacter(
  "", // your character id
);
const msg = await d.DM();
await msg?.sendMessage("hello!");
