import Foundation

enum HavkarVoipParseError: Error, Equatable {
    case reason(String)

    var code: String {
        switch self {
        case .reason(let s): return s
        }
    }
}

/// Validated VoIP push payload (minimal fields — no message body / no extra PII).
/// Server + client share the same shape. Expired or invalid payloads still must
/// be reported to CallKit (Apple rule); the manager ends them immediately after.
struct HavkarVoipPayload: Equatable {
    let callId: String
    let conversationId: String
    let modality: String
    let callerName: String
    let kind: String
    let exp: TimeInterval
    let uuid: UUID

    var isExpired: Bool {
        Date().timeIntervalSince1970 > exp
    }

    var isClearOrEnd: Bool {
        kind == "call_clear" || kind == "end" || kind == "cancel"
    }

    var isVideo: Bool {
        modality.lowercased() == "video"
    }

    static func parse(_ raw: [AnyHashable: Any]) -> Result<HavkarVoipPayload, HavkarVoipParseError> {
        func str(_ key: String) -> String {
            String(describing: raw[key] ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let callId = str("call_id")
        let conversationId = str("conversation_id")
        let modality = str("modality").isEmpty ? "audio" : str("modality")
        let kind = str("kind").isEmpty ? "call" : str("kind")
        var caller = str("caller_name")
        if caller.isEmpty { caller = str("from_name") }
        if caller.isEmpty { caller = "HAVKAR" }
        if caller.count > 64 { caller = String(caller.prefix(64)) }

        guard !callId.isEmpty, callId.count <= 80 else {
            return .failure(.reason("call_id_invalid"))
        }
        guard !conversationId.isEmpty, conversationId.count <= 80 else {
            return .failure(.reason("conversation_id_invalid"))
        }

        let expRaw = raw["exp"]
        let exp: TimeInterval
        if let n = expRaw as? NSNumber {
            exp = n.doubleValue
        } else if let s = expRaw as? String, let v = Double(s) {
            exp = v
        } else {
            return .failure(.reason("exp_missing"))
        }

        let uuid: UUID
        if let u = UUID(uuidString: str("uuid")), !str("uuid").isEmpty {
            uuid = u
        } else if let u = UUID(uuidString: callId) {
            uuid = u
        } else {
            uuid = uuidFromCallId(callId)
        }

        return .success(
            HavkarVoipPayload(
                callId: callId,
                conversationId: conversationId,
                modality: modality,
                callerName: caller,
                kind: kind,
                exp: exp,
                uuid: uuid
            )
        )
    }

    static func parseJSONData(_ data: Data) -> Result<HavkarVoipPayload, HavkarVoipParseError> {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [AnyHashable: Any] else {
            return .failure(.reason("json_invalid"))
        }
        return parse(obj)
    }

    private static func uuidFromCallId(_ callId: String) -> UUID {
        var bytes = [UInt8](repeating: 0, count: 16)
        let utf = Array(callId.utf8)
        for i in 0..<16 {
            bytes[i] = utf.isEmpty ? UInt8(i) : utf[i % utf.count] &+ UInt8(i)
        }
        bytes[6] = (bytes[6] & 0x0F) | 0x40
        bytes[8] = (bytes[8] & 0x3F) | 0x80
        return UUID(uuid: (
            bytes[0], bytes[1], bytes[2], bytes[3],
            bytes[4], bytes[5], bytes[6], bytes[7],
            bytes[8], bytes[9], bytes[10], bytes[11],
            bytes[12], bytes[13], bytes[14], bytes[15]
        ))
    }
}
