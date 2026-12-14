import XCTest

/// Compiles HavkarVoipPayload.swift into the test target (same pattern as HavkarLinksTests).
final class HavkarVoipPayloadTests: XCTestCase {
    func testParseValidCallPayload() {
        let exp = Date().timeIntervalSince1970 + 8
        let result = HavkarVoipPayload.parse([
            "call_id": "11111111-1111-4111-8111-111111111111",
            "conversation_id": "22222222-2222-4222-8222-222222222222",
            "modality": "video",
            "caller_name": "Alice",
            "kind": "call",
            "exp": exp
        ])
        switch result {
        case .failure(let reason):
            XCTFail(reason)
        case .success(let p):
            XCTAssertEqual(p.modality, "video")
            XCTAssertTrue(p.isVideo)
            XCTAssertFalse(p.isClearOrEnd)
            XCTAssertEqual(p.callerName, "Alice")
            XCTAssertFalse(p.isExpired)
        }
    }

    func testRejectMissingExp() {
        let result = HavkarVoipPayload.parse([
            "call_id": "c1",
            "conversation_id": "conv1",
            "kind": "call"
        ])
        if case .failure(let reason) = result {
            XCTAssertEqual(reason, "exp_missing")
        } else {
            XCTFail("expected failure")
        }
    }

    func testCallerNameTruncated() {
        let long = String(repeating: "ن", count: 100)
        let result = HavkarVoipPayload.parse([
            "call_id": "c1",
            "conversation_id": "conv1",
            "caller_name": long,
            "exp": Date().timeIntervalSince1970 + 5,
            "kind": "call"
        ])
        if case .success(let p) = result {
            XCTAssertEqual(p.callerName.count, 64)
        } else {
            XCTFail("expected success")
        }
    }

    func testClearKind() {
        let result = HavkarVoipPayload.parse([
            "call_id": "c1",
            "conversation_id": "conv1",
            "kind": "call_clear",
            "exp": Date().timeIntervalSince1970 + 5
        ])
        if case .success(let p) = result {
            XCTAssertTrue(p.isClearOrEnd)
        } else {
            XCTFail("expected success")
        }
    }

    func testExpiredFlag() {
        let result = HavkarVoipPayload.parse([
            "call_id": "c1",
            "conversation_id": "conv1",
            "kind": "call",
            "exp": Date().timeIntervalSince1970 - 30
        ])
        if case .success(let p) = result {
            XCTAssertTrue(p.isExpired)
        } else {
            XCTFail("expected success")
        }
    }
}
