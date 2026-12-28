/** Returns the source of one top-level function in chat.html, for behaviour tests in node:vm. */
export function chatFunction(chat, name) {
  const at = chat.search(new RegExp(`^(async )?function ${name}\\(`, "m"));
  if (at < 0) throw new Error("chat.html has no function " + name);
  const end = chat.indexOf("\n}\n", at);
  return chat.slice(at, end + 2);
}
