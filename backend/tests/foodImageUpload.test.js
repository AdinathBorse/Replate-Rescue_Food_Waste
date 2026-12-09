import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { createFoodImageUpload } from "../middleware/foodImageUpload.js";

const startUploadServer = async (t) => {
    const uploadDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "replate-food-upload-"));
    const app = express();
    app.post("/upload", createFoodImageUpload(uploadDirectory), (req, res) => {
        res.status(201).json({ success: true, filename: req.file.filename });
    });

    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
        await new Promise((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
        });
        await fs.rm(uploadDirectory, { recursive: true, force: true });
    });

    return {
        directory: uploadDirectory,
        url: `http://127.0.0.1:${server.address().port}/upload`,
    };
};

const submitFile = async (url, contents, type, filename) => {
    const form = new FormData();
    form.append("image", new Blob([contents], { type }), filename);
    return fetch(url, { method: "POST", body: form });
};

test("food image upload rejects unsupported MIME types with a clear error", async (t) => {
    const server = await startUploadServer(t);
    const response = await submitFile(server.url, "not an image", "text/plain", "notes.txt");
    const body = await response.json();

    assert.equal(response.status, 415);
    assert.equal(body.success, false);
    assert.match(body.message, /JPEG, PNG, or WebP/);
    assert.deepEqual(await fs.readdir(server.directory), []);
});

test("food image upload rejects files larger than 5 MB", async (t) => {
    const server = await startUploadServer(t);
    const contents = Buffer.alloc(5 * 1024 * 1024 + 1);
    const response = await submitFile(server.url, contents, "image/png", "large.png");
    const body = await response.json();

    assert.equal(response.status, 413);
    assert.equal(body.success, false);
    assert.match(body.message, /5 MB or smaller/);
    assert.deepEqual(await fs.readdir(server.directory), []);
});

test("food image upload still stores an accepted image", async (t) => {
    const server = await startUploadServer(t);
    const response = await submitFile(server.url, Buffer.from("image-data"), "image/png", "food.png");
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.success, true);
    assert.match(body.filename, /\.png$/);
    assert.equal((await fs.stat(path.join(server.directory, body.filename))).size, 10);
});
