// By convention, "1" as the 8th character of a BIC marks a passive participant:
// the institution is listed but is not connected to the SWIFT network, so a
// wire cannot be addressed to it directly.
export function isPassiveBic(swiftCode) {
  return (swiftCode || "").charAt(7) === "1";
}

// Checks the structure (4 letters, country, 2 location characters, optional
// 3-character branch) and that the code belongs to the country it is filed under
export function isValidBic(swiftCode, country) {
  const iso = country === "uk" ? "GB" : (country || "").toUpperCase();
  return (
    /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(swiftCode || "") &&
    swiftCode.slice(4, 6) === iso
  );
}

// The fields that lists and tables render; keeps client payloads small
export function toSwiftListItem(item) {
  return {
    slug: item.slug,
    bank_name: item.bank_name,
    swift_code: item.swift_code,
    city: item.city,
    country: item.country,
    address: item.address,
  };
}
