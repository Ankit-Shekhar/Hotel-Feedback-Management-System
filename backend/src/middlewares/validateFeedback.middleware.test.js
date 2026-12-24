import assert from "node:assert/strict";
import { test } from "node:test";
import { errorMiddleware } from "./errorMiddleware.js";
import { validateFeedback } from "./validateFeedback.middleware.js";

const validBody = () => ({
    hotelId: "507f1f77bcf86cd799439011",
    userName: "Test Guest",
    contact: "guest-123",
    ratings: { overall: 5, food: 4, service: 5, ambience: 4 },
    suggestion: "A pleasant visit.",
});

const requiredMessages = {
    contact: "Contact is required",
    userName: "User name is required",
    hotelId: "Hotel ID is required",
};

function invoke(body) {
    const nextCalls = [];
    validateFeedback({ body }, null, (error) => nextCalls.push(error));
    return nextCalls;
}

function assertBadRequest(error, message) {
    assert.equal(error?.statusCode, 400);
    assert.equal(error?.success, false);
    assert.equal(error?.data, null);
    assert.deepEqual(error?.errors, []);
    assert.equal(error?.message, message);

    let statusCode;
    let body;
    const response = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(value) {
            body = value;
            return this;
        },
    };
    const originalConsoleError = console.error;
    try {
        console.error = () => {};
        errorMiddleware(error, {}, response, () => {});
    } finally {
        console.error = originalConsoleError;
    }
    assert.equal(statusCode, 400);
    assert.equal(body?.success, false);
    assert.equal(body?.statusCode, 400);
    assert.equal(body?.message, message);
    assert.deepEqual(body?.errors, []);
}

for (const field of Object.keys(requiredMessages)) {
    test(`rejects missing ${field} with the existing 400 error shape`, () => {
        const body = validBody();
        delete body[field];

        const calls = invoke(body);
        assert.equal(calls.length, 1);
        assertBadRequest(calls[0], requiredMessages[field]);
    });

    test(`rejects non-string ${field} with HTTP 400`, () => {
        const body = validBody();
        body[field] = 42;

        const calls = invoke(body);
        assert.equal(calls.length, 1);
        assertBadRequest(calls[0], `${field === "userName" ? "User name" : field === "hotelId" ? "Hotel ID" : "Contact"} must be a string`);
    });

    test(`rejects blank ${field} with its existing required-field message`, () => {
        const body = validBody();
        body[field] = " \t ";

        const calls = invoke(body);
        assert.equal(calls.length, 1);
        assertBadRequest(calls[0], requiredMessages[field]);
    });
}

test("accepts valid feedback input and calls next without an error", () => {
    const calls = invoke(validBody());

    assert.equal(calls.length, 1);
    assert.equal(calls[0], undefined);
});
