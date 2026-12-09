import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import userModel from "../models/userModel.js";
import donationModel from "../models/donationModel.js";
import authMiddleware from "../middleware/auth.js";
import approvedNgoOnly from "../middleware/approvedNgoOnly.js";
import approvedRestaurantOnly from "../middleware/approvedRestaurantOnly.js";
import { ngoOnly, restaurantOnly } from "../middleware/requireRole.js";
import donationRouter from "../routes/donationRoutes.js";
import { createDonationHandlers, getDonation, listNgoClaims } from "../controllers/donationController.js";

const restaurantId = "507f1f77bcf86cd799439011";
const secondRestaurantId = "507f1f77bcf86cd799439012";
const ngoId = "507f1f77bcf86cd799439013";
const secondNgoId = "507f1f77bcf86cd799439014";
const donationId = "507f1f77bcf86cd799439015";
const now = new Date("2026-03-01T12:00:00.000Z");

const validInput = () => ({
    foodName: "Prepared meals",
    description: "Freshly prepared",
    category: "Meals",
    quantity: 12,
    unit: "portions",
    dietaryType: "vegetarian",
    allergens: ["nuts"],
    preparedAt: "2026-03-01T10:00:00.000Z",
    useBy: "2026-03-02T18:00:00.000Z",
    pickupStart: "2026-03-01T13:00:00.000Z",
    pickupEnd: "2026-03-01T17:00:00.000Z",
    pickupAddress: "1 Example Street",
});

const makeResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});

const makeQuery = (result) => ({
    select() {
        return this;
    },
    sort() {
        return this;
    },
    skip() {
        return this;
    },
    limit() {
        return this;
    },
    then(resolve, reject) {
        return Promise.resolve(result).then(resolve, reject);
    },
});

const donationDocument = (overrides = {}) => ({
    _id: donationId,
    restaurantId,
    foodName: "Prepared meals",
    status: "available",
    useBy: new Date("2026-03-02T18:00:00.000Z"),
    pickupStart: new Date("2026-03-01T13:00:00.000Z"),
    pickupEnd: new Date("2026-03-01T17:00:00.000Z"),
    pickupAddress: "1 Example Street",
    ...overrides,
});

const invoke = async (handler, request) => {
    const response = makeResponse();
    await handler(request, response);
    return response;
};

const invokeMiddleware = async (middleware, user) => {
    const response = makeResponse();
    let nextCalled = false;
    middleware({ user }, response, () => {
        nextCalled = true;
    });
    return { response, nextCalled };
};

test("Donation model keeps pickup address private by default and indexes ownership/status queries", () => {
    assert.equal(donationModel.schema.path("pickupAddress").options.select, false);
    assert.equal(donationModel.schema.path("restaurantId").options.ref, "user");
    assert.equal(donationModel.schema.path("claimedByNgoId").options.ref, "user");
    assert.equal(donationModel.schema.path("status").options.default, "available");
    const indexKeys = donationModel.schema.indexes().map(([keys]) => Object.keys(keys).join(","));
    assert.ok(indexKeys.includes("restaurantId,status,createdAt"));
    assert.ok(indexKeys.includes("status,category,useBy,pickupEnd"));
    assert.ok(indexKeys.includes("claimedByNgoId,status,createdAt"));
});

test("approved NGO guard requires an active NGO with current approved verification", async () => {
    assert.equal((await invokeMiddleware(approvedNgoOnly, {
        role: "ngo",
        accountStatus: "active",
        ngoVerificationStatus: "approved",
    })).nextCalled, true);

    for (const user of [
        { role: "ngo", accountStatus: "active", ngoVerificationStatus: "pending" },
        { role: "ngo", accountStatus: "active", ngoVerificationStatus: "rejected" },
        { role: "ngo", accountStatus: "suspended", ngoVerificationStatus: "approved" },
        { role: "user", accountStatus: "active", ngoVerificationStatus: "approved" },
    ]) {
        assert.equal((await invokeMiddleware(approvedNgoOnly, user)).response.statusCode, 403);
    }
});

test("authentication attaches NGO verification status from the current user record", async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    const originalFindById = userModel.findById;
    process.env.JWT_SECRET = "donation-auth-test-secret";
    userModel.findById = () => ({
        select: async () => ({
            _id: ngoId,
            role: "ngo",
            accountStatus: "active",
            ngoVerificationStatus: "approved",
        }),
    });
    t.after(() => {
        userModel.findById = originalFindById;
        if (originalSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalSecret;
        }
    });

    const response = makeResponse();
    const request = {
        headers: { token: jwt.sign({ id: ngoId, role: "admin" }, process.env.JWT_SECRET) },
    };
    let nextCalled = false;
    await authMiddleware(request, response, () => {
        nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(request.user.role, "ngo");
    assert.equal(request.user.ngoVerificationStatus, "approved");
});

test("donation routes reuse authentication, role, and approval middleware", async () => {
    const routeFor = (path, method) => donationRouter.stack.find((layer) => (
        layer.route?.path === path && layer.route.methods[method]
    ));
    const createHandlers = routeFor("/", "post").route.stack.map((layer) => layer.handle);
    assert.deepEqual(createHandlers.slice(0, 3), [
        authMiddleware,
        restaurantOnly,
        approvedRestaurantOnly,
    ]);

    const browseHandlers = routeFor("/available", "get").route.stack.map((layer) => layer.handle);
    assert.deepEqual(browseHandlers.slice(0, 3), [authMiddleware, ngoOnly, approvedNgoOnly]);

    const claimsHandlers = routeFor("/ngo/my-claims", "get").route.stack.map((layer) => layer.handle);
    assert.deepEqual(claimsHandlers, [authMiddleware, ngoOnly, approvedNgoOnly, listNgoClaims]);

    const adminDetails = routeFor("/:id", "get").route.stack.map((layer) => layer.handle);
    assert.equal(adminDetails[0], authMiddleware);
    assert.equal(typeof adminDetails[1], "function");
    assert.notEqual(adminDetails[1], getDonation);
    assert.equal(adminDetails.at(-1), getDonation);
    assert.equal((await invokeMiddleware(adminDetails[1], {
        role: "ngo",
        accountStatus: "active",
        ngoVerificationStatus: "pending",
    })).response.statusCode, 403);
    assert.equal((await invokeMiddleware(adminDetails[1], {
        role: "ngo",
        accountStatus: "active",
        ngoVerificationStatus: "approved",
    })).nextCalled, true);
});

test("NGO claims are filtered by the authenticated NGO and include only authorized pickup data", async () => {
    let filter;
    let projection;
    let population;
    let sort;
    const donation = donationDocument({
        status: "reserved",
        claimedByNgoId: ngoId,
        restaurantId: { _id: restaurantId, name: "Community Kitchen" },
        claimedAt: now,
    });
    const query = {
        select(value) {
            projection = value;
            return this;
        },
        populate(value) {
            population = value;
            return this;
        },
        sort(value) {
            sort = value;
            return Promise.resolve([donation]);
        },
    };
    const handlers = createDonationHandlers({
        find(value) {
            filter = value;
            return query;
        },
    });
    const response = await invoke(handlers.listNgoClaims, {
        user: { userId: ngoId, role: "ngo" },
        query: { ngoId: secondNgoId },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(filter, { claimedByNgoId: ngoId });
    assert.equal(projection.includes("+pickupAddress"), true);
    assert.deepEqual(population, { path: "restaurantId", select: "name" });
    assert.deepEqual(sort, { claimedAt: -1 });
    assert.equal(response.body.data[0].pickupAddress, "1 Example Street");
    assert.equal(response.body.data[0].restaurantId.name, "Community Kitchen");
});

test("approved restaurant creates an available donation using only server-owned identity and status", async () => {
    let created;
    const handlers = createDonationHandlers({
        create: async (document) => {
            created = document;
            return { _id: donationId, ...document };
        },
    }, () => now);
    const response = await invoke(handlers.createDonation, {
        body: {
            ...validInput(),
            restaurantId: secondRestaurantId,
            status: "completed",
            claimedByNgoId: secondNgoId,
        },
        user: { userId: restaurantId, role: "restaurant" },
    });

    assert.equal(response.statusCode, 201);
    assert.equal(created.restaurantId, restaurantId);
    assert.equal(created.status, "available");
    assert.equal(created.claimedByNgoId, undefined);
    assert.equal(response.body.data.pickupAddress, "1 Example Street");
});

test("invalid or expired donation dates, invalid quantity, and an overlong pickup window are rejected", async () => {
    let createCalls = 0;
    const handlers = createDonationHandlers({
        create: async () => {
            createCalls += 1;
            return {};
        },
    }, () => now);
    const invalidInputs = [
        { ...validInput(), useBy: "not-a-date" },
        { ...validInput(), useBy: "2026-03-01T11:00:00.000Z" },
        { ...validInput(), pickupEnd: "2026-03-02T19:00:00.000Z" },
        { ...validInput(), pickupEnd: "2026-03-01T12:30:00.000Z" },
        { ...validInput(), preparedAt: "2026-03-01T12:01:00.000Z" },
        { ...validInput(), quantity: 0 },
        { ...validInput(), quantity: "0x10" },
        { ...validInput(), pickupStart: "2026-03-01 13:00:00" },
    ];

    for (const body of invalidInputs) {
        const response = await invoke(handlers.createDonation, {
            body,
            user: { userId: restaurantId, role: "restaurant" },
        });
        assert.equal(response.statusCode, 400);
    }
    assert.equal(createCalls, 0);
});

test("available donation browsing filters expired records, paginates, and omits private address", async () => {
    let findFilter;
    let projection;
    let expiryFilter;
    const handlers = createDonationHandlers({
        updateMany: async (filter) => {
            expiryFilter = filter;
        },
        find: (filter) => {
            findFilter = filter;
            return {
                ...makeQuery([]),
                select(fields) {
                    projection = fields;
                    return this;
                },
            };
        },
        countDocuments: async () => 21,
    }, () => now);

    const response = await invoke(handlers.listAvailableDonations, {
        query: { page: "2", limit: "10", category: " Meals " },
        user: { userId: ngoId, role: "ngo", ngoVerificationStatus: "approved" },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.pagination.page, 2);
    assert.equal(response.body.pagination.totalPages, 3);
    assert.equal(findFilter.status, "available");
    assert.deepEqual(findFilter.useBy, { $gt: now });
    assert.deepEqual(findFilter.pickupEnd, { $gt: now });
    assert.equal(findFilter.category, "Meals");
    assert.equal(projection.includes("pickupAddress"), false);
    assert.deepEqual(expiryFilter.status, { $in: ["available", "reserved"] });
    assert.equal(expiryFilter.$or.length, 2);
});

test("approved NGO claim is one atomic conditional update and returns the address only on success", async () => {
    let updateFilter;
    let updateDocument;
    const handlers = createDonationHandlers({
        updateMany: async () => {},
        findOneAndUpdate: (filter, update) => {
            updateFilter = filter;
            updateDocument = update;
            return makeQuery(donationDocument({
                status: "reserved",
                claimedByNgoId: ngoId,
                claimedAt: now,
            }));
        },
        findById: () => makeQuery(null),
    }, () => now);

    const response = await invoke(handlers.claimDonation, {
        params: { id: donationId },
        body: { claimedByNgoId: secondNgoId, status: "completed" },
        user: { userId: ngoId, role: "ngo" },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(updateFilter.status, "available");
    assert.deepEqual(updateFilter.useBy, { $gt: now });
    assert.deepEqual(updateFilter.pickupEnd, { $gt: now });
    assert.equal(updateDocument.$set.status, "reserved");
    assert.equal(updateDocument.$set.claimedByNgoId, ngoId);
    assert.equal(response.body.data.pickupAddress, "1 Example Street");
});

test("two NGOs cannot both claim the same donation", async () => {
    let record = donationDocument();
    const handlers = createDonationHandlers({
        updateMany: async () => {},
        findOneAndUpdate: (filter, update) => {
            if (
                record.status !== filter.status
                || record.useBy <= filter.useBy.$gt
                || record.pickupEnd <= filter.pickupEnd.$gt
            ) {
                return makeQuery(null);
            }
            record = {
                ...record,
                ...update.$set,
                toObject() {
                    return { ...this };
                },
            };
            return makeQuery(record);
        },
        findById: () => makeQuery(record),
    }, () => now);

    const [first, second] = await Promise.all([
        invoke(handlers.claimDonation, {
            params: { id: donationId },
            user: { userId: ngoId, role: "ngo" },
        }),
        invoke(handlers.claimDonation, {
            params: { id: donationId },
            user: { userId: secondNgoId, role: "ngo" },
        }),
    ]);

    assert.deepEqual([first.statusCode, second.statusCode].sort(), [200, 409]);
    assert.ok([ngoId, secondNgoId].includes(record.claimedByNgoId));
});

test("claim fails for expired food and a completed donation cannot be claimed again", async () => {
    let updateFilter;
    let lookup = donationDocument({ status: "completed" });
    const handlers = createDonationHandlers({
        updateMany: async (filter, update) => {
            updateFilter = filter;
            assert.deepEqual(update.$set, { status: "expired" });
        },
        findOneAndUpdate: () => makeQuery(null),
        findById: () => makeQuery(lookup),
    }, () => now);

    const response = await invoke(handlers.claimDonation, {
        params: { id: donationId },
        user: { userId: ngoId, role: "ngo" },
    });
    assert.equal(response.statusCode, 409);
    assert.equal(updateFilter.status.$in.includes("completed"), false);

    lookup = null;
    const missingResponse = await invoke(handlers.claimDonation, {
        params: { id: donationId },
        user: { userId: ngoId, role: "ngo" },
    });
    assert.equal(missingResponse.statusCode, 404);
});

test("NGO details hide address from unrelated NGOs and disclose it to the claimant", async () => {
    const findById = () => makeQuery(donationDocument({
        status: "reserved",
        claimedByNgoId: ngoId,
        claimedAt: now,
    }));
    const handlers = createDonationHandlers({ findById }, () => now);

    const unrelated = await invoke(handlers.getDonation, {
        params: { id: donationId },
        user: { userId: secondNgoId, role: "ngo", ngoVerificationStatus: "approved" },
    });
    assert.equal(unrelated.body.data.pickupAddress, undefined);
    assert.equal(unrelated.body.data.restaurantId, undefined);
    assert.equal(unrelated.body.data.claimedByNgoId, undefined);

    const claimant = await invoke(handlers.getDonation, {
        params: { id: donationId },
        user: { userId: ngoId, role: "ngo", ngoVerificationStatus: "approved" },
    });
    assert.equal(claimant.body.data.pickupAddress, "1 Example Street");
});

test("customers cannot view donation details and unapproved admins are rejected", async () => {
    let lookups = 0;
    const handlers = createDonationHandlers({
        findById: () => {
            lookups += 1;
            return makeQuery(donationDocument());
        },
    }, () => now);
    const customer = await invoke(handlers.getDonation, {
        params: { id: donationId },
        user: { userId: ngoId, role: "user" },
    });
    const unapprovedAdmin = await invoke(handlers.getDonation, {
        params: { id: donationId },
        user: { userId: secondNgoId, role: "admin", platformAdminApproved: false },
    });

    assert.equal(customer.statusCode, 403);
    assert.equal(unapprovedAdmin.statusCode, 403);
    assert.equal(lookups, 0);
});

test("restaurant details are scoped to the owning restaurant", async () => {
    let lookupFilter;
    const handlers = createDonationHandlers({
        findOne: (filter) => {
            lookupFilter = filter;
            return makeQuery(null);
        },
    }, () => now);
    const response = await invoke(handlers.getDonation, {
        params: { id: donationId },
        user: { userId: secondRestaurantId, role: "restaurant" },
    });
    assert.equal(response.statusCode, 404);
    assert.deepEqual(lookupFilter, { _id: donationId, restaurantId: secondRestaurantId });
});

test("another restaurant cannot cancel a donation, while its owner can cancel an eligible one", async () => {
    let updateFilter;
    const deniedHandlers = createDonationHandlers({
        findOneAndUpdate: (filter) => {
            updateFilter = filter;
            return makeQuery(null);
        },
        findById: () => makeQuery(donationDocument()),
    }, () => now);
    const denied = await invoke(deniedHandlers.cancelDonation, {
        params: { id: donationId },
        user: { userId: secondRestaurantId, role: "restaurant" },
    });
    assert.equal(denied.statusCode, 404);
    assert.equal(updateFilter.restaurantId, secondRestaurantId);

    const ownerHandlers = createDonationHandlers({
        findOneAndUpdate: (filter, update) => {
            updateFilter = filter;
            assert.deepEqual(update.$set, { status: "cancelled" });
            return makeQuery(donationDocument({ status: "cancelled" }));
        },
    }, () => now);
    const owner = await invoke(ownerHandlers.cancelDonation, {
        params: { id: donationId },
        user: { userId: restaurantId, role: "restaurant" },
    });
    assert.equal(owner.statusCode, 200);
    assert.deepEqual(updateFilter.status, { $in: ["available", "reserved"] });

    const handedOverHandlers = createDonationHandlers({
        findOneAndUpdate: () => makeQuery(null),
        findById: () => makeQuery(donationDocument({ status: "handed_over" })),
    }, () => now);
    const afterHandover = await invoke(handedOverHandlers.cancelDonation, {
        params: { id: donationId },
        user: { userId: restaurantId, role: "restaurant" },
    });
    assert.equal(afterHandover.statusCode, 409);
});

test("only the owning restaurant can confirm a reserved donation handover", async () => {
    let filter;
    const handlers = createDonationHandlers({
        findOneAndUpdate: (queryFilter, update) => {
            filter = queryFilter;
            assert.equal(update.$set.status, "handed_over");
            assert.equal(update.$set.handedOverAt, now);
            return makeQuery(queryFilter.restaurantId === restaurantId
                ? donationDocument({ status: "handed_over" })
                : null);
        },
        findById: () => makeQuery(donationDocument({ status: "reserved", claimedByNgoId: ngoId })),
    }, () => now);
    const unrelated = await invoke(handlers.confirmHandover, {
        params: { id: donationId },
        user: { userId: secondRestaurantId, role: "restaurant" },
    });
    assert.equal(unrelated.statusCode, 404);

    const response = await invoke(handlers.confirmHandover, {
        params: { id: donationId },
        user: { userId: restaurantId, role: "restaurant" },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(filter.restaurantId, restaurantId);
    assert.equal(filter.status, "reserved");
    assert.deepEqual(filter.claimedByNgoId, { $ne: null });
});

test("only the claiming NGO can confirm receipt after handover", async () => {
    let filter;
    const handlers = createDonationHandlers({
        findOneAndUpdate: (queryFilter, update) => {
            filter = queryFilter;
            assert.equal(update.$set.status, "completed");
            assert.equal(update.$set.completedAt, now);
            return makeQuery(queryFilter.claimedByNgoId === ngoId
                ? donationDocument({ status: "completed" })
                : null);
        },
        findById: () => makeQuery(donationDocument({
            status: "handed_over",
            claimedByNgoId: ngoId,
        })),
    }, () => now);
    const unrelated = await invoke(handlers.confirmReceipt, {
        params: { id: donationId },
        user: { userId: secondNgoId, role: "ngo" },
    });
    assert.equal(unrelated.statusCode, 404);

    const response = await invoke(handlers.confirmReceipt, {
        params: { id: donationId },
        user: { userId: ngoId, role: "ngo" },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(filter.claimedByNgoId, ngoId);
    assert.equal(filter.status, "handed_over");
    assert.equal(response.body.data.pickupAddress, undefined);
});

test("invalid donation IDs are rejected before database access", async () => {
    let databaseCalls = 0;
    const handlers = createDonationHandlers({
        findById: () => {
            databaseCalls += 1;
            return makeQuery(null);
        },
    }, () => now);
    const response = await invoke(handlers.getDonation, {
        params: { id: "not-an-object-id" },
        user: { userId: ngoId, role: "ngo" },
    });
    assert.equal(response.statusCode, 400);
    assert.equal(databaseCalls, 0);
});
