import postgres from "postgres";

// Used by the site and, through a relative import, by the bots in scripts/.
let sql;

export function getDb() {
  if (!process.env.NEWS_DATABASE_URL) throw new Error("NEWS_DATABASE_URL is not set");
  sql ??= postgres(process.env.NEWS_DATABASE_URL, {
    max: 3,
    idle_timeout: 60,
    connect_timeout: 15,
    connection: { TimeZone: "UTC" },
    types: {
      // Dates as ISO strings, because verification compares them as text
      date: {
        to: 1184,
        from: [1184],
        serialize: (value) => new Date(value).toISOString(),
        parse: (value) => new Date(value).toISOString(),
      },
      bigint: { to: 20, from: [20], serialize: String, parse: Number },
    },
  });
  return sql;
}
