import { createClient } from "@supabase/supabase-js";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(
    typeof __filename === "string"
        ? __filename
        : path.join(process.cwd(), "api/flights.js")
);

function bearerToken(req) {
    const header = req.headers?.authorization;
    const value = Array.isArray(header) ? header[0] : header;
    const authorization = typeof value === "string" ? value : "";

    if (!authorization.startsWith("Bearer ")) {
        return "";
    }

    return authorization.slice(7).trim();
}

async function requireHavkarUser(req) {
    const accessToken = bearerToken(req);

    if (!accessToken) {
        return {
            user: null,
            status: 401,
            error: "Authentication required"
        };
    }

    const preview = require("../lib/havkar-preview-supabase.cjs");
    let supabaseAdmin;
    if (preview.isPreviewRuntime()) {
        const authClient = preview.previewAuthClient();
        if (!authClient.ok) {
            return {
                user: null,
                status: 500,
                error: "Server configuration error"
            };
        }
        supabaseAdmin = authClient.client;
    } else {
        if (
            !process.env.SUPABASE_URL ||
            !process.env.SUPABASE_SERVICE_ROLE_KEY
        ) {
            console.error(
                "Missing required server environment variables"
            );

            return {
                user: null,
                status: 500,
                error: "Server configuration error"
            };
        }

        supabaseAdmin = createClient(
            process.env.SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false
                }
            }
        );
    }

    const { data, error } =
        await supabaseAdmin.auth.getUser(accessToken);

    if (error || !data?.user) {
        return {
            user: null,
            status: 401,
            error: "Invalid or expired session"
        };
    }

    return {
        user: data.user,
        status: null,
        error: null
    };
}

async function handler(req, res) {
    const { buildDuffelDeviceHeaders } = await import("../lib/duffel-device-headers.cjs");
    // =========================================================
    // HAVKAR GLOBAL FLIGHT SEARCH API
    // Provider: Duffel
    //
    // Supports:
    // - Global airport / city IATA codes
    // - One Way
    // - Round Trip
    // - Adults
    // - Children with real ages
    // - Infants with real ages
    // - Economy
    // - Premium Economy
    // - Business
    // - First
    //
    // IMPORTANT:
    // Duffel secret token stays SERVER-SIDE only.
    // A verified HAVKAR user is required before Duffel is called.
    // =========================================================

    // =========================================================
    // METHOD
    // =========================================================

    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");

        return res.status(405).json({
            ok: false,
            error: "Method not allowed"
        });
    }

    const auth = await requireHavkarUser(req);

    if (!auth.user) {
        return res.status(auth.status).json({
            ok: false,
            error: auth.error
        });
    }

    // =========================================================
    // DUFFEL TOKEN
    // =========================================================

    const token =
        process.env.DUFFEL_ACCESS_TOKEN;

    if (!token) {
        return res.status(500).json({
            ok: false,
            error:
                "DUFFEL_ACCESS_TOKEN is not configured."
        });
    }

    try {
        // =====================================================
        // BODY
        // =====================================================

        const body =
            req.body &&
            typeof req.body === "object"
                ? req.body
                : {};

        if (String(body.action || "") === "suggest_places") {
            const query = String(body.query || "").trim();
            if (query.length < 2) {
                return res.status(400).json({
                    ok: false,
                    error: "Enter at least 2 characters to look up airports or cities.",
                    places: []
                });
            }

            const suggestUrl =
                "https://api.duffel.com/places/suggestions?query=" +
                encodeURIComponent(query);

            const suggestResponse = await fetch(suggestUrl, {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Duffel-Version": "v2",
                    Accept: "application/json",
                    ...buildDuffelDeviceHeaders(req)
                }
            });

            const suggestPayload = await suggestResponse.json().catch(function () {
                return null;
            });

            if (!suggestResponse.ok) {
                return res.status(suggestResponse.status === 401 ? 502 : suggestResponse.status).json({
                    ok: false,
                    error: "Airport lookup is unavailable from the flight supplier right now.",
                    places: []
                });
            }

            const rows = Array.isArray(suggestPayload && suggestPayload.data)
                ? suggestPayload.data
                : [];
            const places = [];
            rows.forEach(function (row) {
                if (!row || typeof row !== "object") return;
                const iata = String(row.iata_code || "").trim().toUpperCase();
                if (!/^[A-Z]{3}$/.test(iata)) return;
                places.push({
                    iata_code: iata,
                    name: row.name || null,
                    city_name: row.city_name || (row.city && row.city.name) || null,
                    type: row.type || null,
                    country_code: row.iata_country_code || row.country_code || null
                });
            });

            return res.status(200).json({
                ok: true,
                action: "suggest_places",
                query: query,
                places: places.slice(0, 8),
                honesty:
                    places.length > 0
                        ? "Airport and city codes come from the flight supplier. HAVKAR does not invent IATA codes."
                        : "No supplier airport or city match for that query. Nothing was invented."
            });
        }

        const {
            origin,
            destination,
            departure_date,
            return_date = null,

            // New professional passenger format
            adults,
            child_ages,
            infant_ages,

            // Backward compatibility with current tickets.html
            passengers,

            cabin_class = "economy"
        } = body;

        // =====================================================
        // NORMALIZE ROUTE
        // =====================================================

        const cleanOrigin =
            String(origin || "")
                .trim()
                .toUpperCase();

        const cleanDestination =
            String(destination || "")
                .trim()
                .toUpperCase();

        // Airport IATA or metropolitan/city IATA.
        // Both use standard 3-letter codes.
        const iataPattern =
            /^[A-Z]{3}$/;

        if (!iataPattern.test(cleanOrigin)) {
            return res.status(400).json({
                ok: false,
                error:
                    "Origin must be a valid 3-letter IATA airport or city code."
            });
        }

        if (!iataPattern.test(cleanDestination)) {
            return res.status(400).json({
                ok: false,
                error:
                    "Destination must be a valid 3-letter IATA airport or city code."
            });
        }

        if (
            cleanOrigin ===
            cleanDestination
        ) {
            return res.status(400).json({
                ok: false,
                error:
                    "Origin and destination must be different."
            });
        }

        // =====================================================
        // DATE HELPERS
        // =====================================================

        const datePattern =
            /^\d{4}-\d{2}-\d{2}$/;

        function isValidCalendarDate(value) {
            if (
                typeof value !== "string" ||
                !datePattern.test(value)
            ) {
                return false;
            }

            const parts =
                value.split("-");

            const year =
                Number(parts[0]);

            const month =
                Number(parts[1]);

            const day =
                Number(parts[2]);

            const date =
                new Date(
                    Date.UTC(
                        year,
                        month - 1,
                        day
                    )
                );

            return (
                date.getUTCFullYear() === year &&
                date.getUTCMonth() === month - 1 &&
                date.getUTCDate() === day
            );
        }

        function todayUtcDateString() {
            const now =
                new Date();

            const year =
                now.getUTCFullYear();

            const month =
                String(
                    now.getUTCMonth() + 1
                ).padStart(2, "0");

            const day =
                String(
                    now.getUTCDate()
                ).padStart(2, "0");

            return `${year}-${month}-${day}`;
        }

        // =====================================================
        // DEPARTURE DATE
        // =====================================================

        const departureDate =
            String(
                departure_date || ""
            ).trim();

        if (
            !isValidCalendarDate(
                departureDate
            )
        ) {
            return res.status(400).json({
                ok: false,
                error:
                    "A valid departure_date is required in YYYY-MM-DD format."
            });
        }

        const today =
            todayUtcDateString();

        if (departureDate < today) {
            return res.status(400).json({
                ok: false,
                error:
                    "Departure date cannot be in the past."
            });
        }

        // =====================================================
        // RETURN DATE
        // =====================================================

        let returnDate = null;

        if (
            return_date !== undefined &&
            return_date !== null &&
            String(return_date).trim() !== ""
        ) {
            returnDate =
                String(
                    return_date
                ).trim();

            if (
                !isValidCalendarDate(
                    returnDate
                )
            ) {
                return res.status(400).json({
                    ok: false,
                    error:
                        "return_date must be a valid date in YYYY-MM-DD format."
                });
            }

            if (
                returnDate <
                departureDate
            ) {
                return res.status(400).json({
                    ok: false,
                    error:
                        "Return date cannot be before departure date."
                });
            }
        }

        // =====================================================
        // CABIN CLASS
        // =====================================================

        const allowedCabins = [
            "economy",
            "premium_economy",
            "business",
            "first"
        ];

        const cabinClass =
            String(
                cabin_class ||
                "economy"
            )
                .trim()
                .toLowerCase();

        if (
            !allowedCabins.includes(
                cabinClass
            )
        ) {
            return res.status(400).json({
                ok: false,
                error:
                    "Invalid cabin class."
            });
        }

        // =====================================================
        // PASSENGER HELPERS
        // =====================================================

        function integerOrNull(value) {
            if (
                value === "" ||
                value === null ||
                value === undefined
            ) {
                return null;
            }

            const number =
                Number(value);

            if (
                !Number.isFinite(number) ||
                !Number.isInteger(number)
            ) {
                return null;
            }

            return number;
        }

        function normalizeAgeArray(
            value,
            label
        ) {
            if (
                value === undefined ||
                value === null ||
                value === ""
            ) {
                return [];
            }

            const source =
                Array.isArray(value)
                    ? value
                    : [value];

            const result = [];

            for (
                let index = 0;
                index < source.length;
                index += 1
            ) {
                const age =
                    integerOrNull(
                        source[index]
                    );

                if (
                    age === null ||
                    age < 0 ||
                    age > 17
                ) {
                    throw new Error(
                        `${label} age must be a whole number from 0 to 17.`
                    );
                }

                result.push(age);
            }

            return result;
        }

        // =====================================================
        // ADULTS
        //
        // Backward compatibility:
        // Current HAVKAR tickets.html still sends:
        // passengers: 1
        //
        // Until tickets.html is upgraded, that becomes adults.
        // =====================================================

        let adultCount;

        if (
            adults !== undefined &&
            adults !== null &&
            adults !== ""
        ) {
            adultCount =
                integerOrNull(adults);
        } else {
            adultCount =
                integerOrNull(
                    passengers
                );
        }

        if (adultCount === null) {
            adultCount = 1;
        }

        if (
            adultCount < 1 ||
            adultCount > 9
        ) {
            return res.status(400).json({
                ok: false,
                error:
                    "Adults must be between 1 and 9."
            });
        }

        // =====================================================
        // CHILD / INFANT AGES
        // =====================================================

        let childAges;
        let infantAges;

        try {
            childAges =
                normalizeAgeArray(
                    child_ages,
                    "Child"
                );

            infantAges =
                normalizeAgeArray(
                    infant_ages,
                    "Infant"
                );
        } catch (error) {
            return res.status(400).json({
                ok: false,
                error:
                    error?.message ||
                    "Invalid passenger age."
            });
        }

        // =====================================================
        // AGE VALIDATION
        //
        // HAVKAR UI convention:
        // Infant = 0-1
        // Child  = 2-17
        //
        // Duffel receives the actual age.
        // Airline ultimately determines fare/passenger category.
        // =====================================================

        for (
            const age of infantAges
        ) {
            if (
                age < 0 ||
                age > 1
            ) {
                return res.status(400).json({
                    ok: false,
                    error:
                        "Infant age must be 0 or 1."
                });
            }
        }

        for (
            const age of childAges
        ) {
            if (
                age < 2 ||
                age > 17
            ) {
                return res.status(400).json({
                    ok: false,
                    error:
                        "Child age must be between 2 and 17."
                });
            }
        }

        // =====================================================
        // TOTAL PASSENGERS
        // =====================================================

        const totalPassengers =
            adultCount +
            childAges.length +
            infantAges.length;

        if (
            totalPassengers < 1 ||
            totalPassengers > 9
        ) {
            return res.status(400).json({
                ok: false,
                error:
                    "Total passengers must be between 1 and 9."
            });
        }

        // =====================================================
        // BUILD DUFFEL PASSENGERS
        //
        // Adults:
        // { type: "adult" }
        //
        // Under 18:
        // { age: actualAge }
        //
        // Do NOT send age + type together.
        // =====================================================

        const duffelPassengers = [];

        for (
            let index = 0;
            index < adultCount;
            index += 1
        ) {
            duffelPassengers.push({
                type: "adult"
            });
        }

        for (
            const age of childAges
        ) {
            duffelPassengers.push({
                age
            });
        }

        for (
            const age of infantAges
        ) {
            duffelPassengers.push({
                age
            });
        }

        // =====================================================
        // BUILD SLICES
        //
        // One Way:
        // origin -> destination
        //
        // Round Trip:
        // origin -> destination
        // destination -> origin
        // =====================================================

        const slices = [
            {
                origin:
                    cleanOrigin,

                destination:
                    cleanDestination,

                departure_date:
                    departureDate
            }
        ];

        if (returnDate) {
            slices.push({
                origin:
                    cleanDestination,

                destination:
                    cleanOrigin,

                departure_date:
                    returnDate
            });
        }

        // =====================================================
        // DUFFEL REQUEST
        // =====================================================

        const duffelBody = {
            data: {
                slices,
                passengers:
                    duffelPassengers,
                cabin_class:
                    cabinClass
            }
        };

        // =====================================================
        // CALL DUFFEL
        //
        // return_offers=true:
        // offers returned directly with offer request.
        //
        // supplier_timeout=15000:
        // preserve current HAVKAR working behaviour.
        // =====================================================

        const duffelResponse =
            await fetch(
                "https://api.duffel.com/air/offer_requests?return_offers=true&supplier_timeout=15000",
                {
                    method: "POST",

                    headers: {
                        "Authorization":
                            `Bearer ${token}`,

                        "Duffel-Version":
                            "v2",

                        "Accept":
                            "application/json",

                        "Content-Type":
                            "application/json",

                        ...buildDuffelDeviceHeaders(req)
                    },

                    body:
                        JSON.stringify(
                            duffelBody
                        )
                }
            );

        // =====================================================
        // SAFE RESPONSE PARSING
        // =====================================================

        const rawResponse =
            await duffelResponse.text();

        let duffelPayload = null;

        if (rawResponse) {
            try {
                duffelPayload =
                    JSON.parse(
                        rawResponse
                    );
            } catch {
                duffelPayload = null;
            }
        }

        // =====================================================
        // DUFFEL ERROR
        // =====================================================

        if (!duffelResponse.ok) {
            const errors =
                Array.isArray(
                    duffelPayload?.errors
                )
                    ? duffelPayload.errors
                    : [];

            const firstError =
                errors[0] || {};

            const message =
                firstError?.message ||
                firstError?.title ||
                duffelPayload?.message ||
                "Duffel flight search failed.";

            return res
                .status(
                    duffelResponse.status
                )
                .json({
                    ok: false,

                    error:
                        String(message),

                    details:
                        errors.map(
                            error => ({
                                title:
                                    error?.title ||
                                    null,

                                message:
                                    error?.message ||
                                    null,

                                code:
                                    error?.code ||
                                    null,

                                field:
                                    error?.source?.field ||
                                    null
                            })
                        )
                });
        }

        // =====================================================
        // RESPONSE DATA
        // =====================================================

        const offerRequest =
            duffelPayload?.data;

        if (
            !offerRequest ||
            typeof offerRequest !== "object"
        ) {
            return res.status(502).json({
                ok: false,
                error:
                    "Duffel returned an invalid flight-search response."
            });
        }

        const offers =
            Array.isArray(
                offerRequest.offers
            )
                ? offerRequest.offers
                : [];

        // =====================================================
        // SUCCESS
        //
        // IMPORTANT:
        // "data" remains the raw Duffel Offer Request.
        //
        // This preserves compatibility with the current
        // tickets.html which reads:
        // payload.data.offers
        // =====================================================

        return res.status(200).json({
            ok: true,

            search: {
                trip_type:
                    returnDate
                        ? "round_trip"
                        : "one_way",

                origin:
                    cleanOrigin,

                destination:
                    cleanDestination,

                departure_date:
                    departureDate,

                return_date:
                    returnDate,

                cabin_class:
                    cabinClass,

                passengers: {
                    adults:
                        adultCount,

                    child_ages:
                        childAges,

                    infant_ages:
                        infantAges,

                    total:
                        totalPassengers
                },

                offers_found:
                    offers.length,

                live_mode:
                    offerRequest?.live_mode === true
            },

            data:
                offerRequest
        });

    } catch (error) {
        // =====================================================
        // SERVER / NETWORK ERROR
        // =====================================================

        console.error(
            "HAVKAR Duffel flight search error:",
            error
        );

        return res.status(500).json({
            ok: false,
            error:
                "Unable to complete the flight search."
        });
    }
}

export default function previewIsolatedFlightsHandler(req, res) {
    return require("../lib/havkar-preview-supabase.cjs").runWithRequest(req, () => handler(req, res));
}
