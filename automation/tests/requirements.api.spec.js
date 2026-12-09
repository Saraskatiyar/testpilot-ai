
const { test, expect } = require("@playwright/test");

test.describe("TestPilot AI - Requirements API", () => {

    // Test 1: Create requirement with valid data
    test("should create a requirement successfully", async ({ request }) => {

        const response = await request.post("/api/requirements", {
            data: {
                title: "Automated Login Test",
                description: "User should login with valid credentials"
            }
        });

        expect(response.status()).toBe(201);

        const responseBody = await response.json();

        expect(responseBody.status).toBe("success");
        expect(responseBody.data.title).toBe("Automated Login Test");
    });


    // Test 2: Submit empty request
    test("should reject an empty request", async ({ request }) => {

        const response = await request.post("/api/requirements", {
            data: {}
        });

        expect(response.status()).toBe(400);
    });


    // Test 3: Submit title containing spaces
    test("should reject a title containing only spaces", async ({ request }) => {

        const response = await request.post("/api/requirements", {
            data: {
                title: "   ",
                description: "Valid description"
            }
        });

        expect(response.status()).toBe(400);
    });


    // Test 4: Submit numeric title
    test("should reject a numeric title", async ({ request }) => {

        const response = await request.post("/api/requirements", {
            data: {
                title: 12345,
                description: "Valid description"
            }
        });

        expect(response.status()).toBe(400);
    });


    // Test 5: Retrieve all requirements
    test("should retrieve all requirements", async ({ request }) => {

        const response = await request.get("/api/requirements");

        expect(response.status()).toBe(200);

        const responseBody = await response.json();

        expect(responseBody.status).toBe("success");
        expect(Array.isArray(responseBody.data)).toBe(true);
    });

});
