import { getSwiftCodes } from "@/lib/data";
import { isPassiveBic, toSwiftListItem } from "@/lib/swift";

const MAX_RESULTS = 5;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase().slice(0, 60);
  const country = searchParams.get("country");
  if (q.length < 2) return Response.json([]);

  const matches = (await getSwiftCodes())
    .filter(
      (item) =>
        (!country || item.country === country) &&
        (item.bank_name.toLowerCase().includes(q) ||
          item.swift_code.toLowerCase().includes(q))
    )
    // Codes that can receive wires first, then names that start with the query
    .sort(
      (a, b) =>
        Number(isPassiveBic(a.swift_code)) - Number(isPassiveBic(b.swift_code)) ||
        Number(b.bank_name.toLowerCase().startsWith(q)) -
        Number(a.bank_name.toLowerCase().startsWith(q))
    )
    .slice(0, MAX_RESULTS)
    .map(toSwiftListItem);

  return Response.json(matches, {
    headers: {
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
