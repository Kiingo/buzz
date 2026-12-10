// The approved mailbox signature on an email card (M-4942; ported from the
// closed Kiingo/buzz PR 276 onto the generated EmailSignatureRow). The
// preview is a server-owned payload drawn in a locked frame; agent component
// props and other templates can never supply or draw it.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import {
  decodeSurface,
  offSurfaceApi,
  SurfaceController,
} from "../core/index.ts";
import { SurfaceView } from "../view/SurfaceView.tsx";

afterEach(cleanup);

const approvedPreview = (html) => ({
  versionId: "version-1",
  contentHash: "a".repeat(64),
  html,
});

const payload = (overrides = {}) => ({
  id: "0192a6b0-0000-7000-8000-0000000000ac",
  catalog: "kiingo.ui/v1",
  template: "email_draft",
  title: "Email",
  revision: 1,
  state: "active",
  root: "root",
  viewer: { canEdit: false, canAct: false },
  components: [
    {
      id: "root",
      type: "Stack",
      props: { children: ["mailbox_signature_preview"] },
    },
    {
      id: "mailbox_signature_preview",
      type: "Text",
      props: { text: "Signature setup" },
    },
  ],
  data: {},
  actions: {},
  ...overrides,
});

function show(value) {
  const surface = decodeSurface(value);
  assert.ok(surface);
  const controller = new SurfaceController(surface, {
    api: offSurfaceApi,
    client: "buzz",
    editsDisabled: true,
  });
  return render(
    React.createElement(SurfaceView, {
      controller,
      host: { apiOrigin: "https://api.kiingo.com", openUrl() {} },
    }),
  );
}

const signatureRow = (container) =>
  container.querySelector('section[aria-label="Email signature"]');

/** Opens the collapsed signature row and returns its toggle. */
function openSignature(container) {
  const row = signatureRow(container);
  assert.ok(row, "email_draft draws the signature row");
  const toggle = row.querySelector("button");
  assert.ok(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(container.querySelector("iframe"), null);
  fireEvent.click(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  return toggle;
}

test("Buzz renders the entire server-approved signature in an isolated frame", () => {
  const { container } = show(
    payload({
      emailSignaturePreview: approvedPreview(
        '<p>Owner</p><img src="data:image/png;base64,fixture"><p>Complete legal footer</p>',
      ),
    }),
  );
  const toggle = openSignature(container);
  assert.match(toggle.textContent, /Approved/);
  const frame = container.querySelector("iframe");
  assert.ok(frame);
  assert.equal(frame.title, "Complete approved email signature");
  assert.equal(frame.getAttribute("sandbox"), "");
  assert.equal(frame.getAttribute("referrerpolicy"), "no-referrer");
  const srcdoc = frame.getAttribute("srcdoc");
  assert.match(srcdoc, /<p>Owner<\/p>/);
  assert.match(srcdoc, /data:image\/png;base64,fixture/);
  assert.match(srcdoc, /Complete legal footer/);
  assert.match(srcdoc, /default-src 'none'/);
  assert.match(srcdoc, /img-src data:/);
  // The signature HTML lives only inside the frame, never in the card's DOM.
  assert.doesNotMatch(
    container.innerHTML.replace(frame.outerHTML, ""),
    /Complete legal footer/,
  );
});

test("agent component props cannot supply a signature preview", () => {
  const value = payload();
  value.components[1].props.html = "<p>Untrusted HTML</p>";
  value.components[1].props.emailSignaturePreview = approvedPreview(
    "<p>Untrusted HTML</p>",
  );
  const { container } = show(value);
  const toggle = openSignature(container);
  assert.match(toggle.textContent, /None approved/);
  assert.equal(container.querySelector("iframe"), null);
  assert.doesNotMatch(container.innerHTML, /Untrusted HTML/);
});

test("a preview without a valid content hash is not drawn", () => {
  const { container } = show(
    payload({
      emailSignaturePreview: {
        versionId: "version-1",
        contentHash: "not-a-sha256",
        html: "<p>Unverified signature</p>",
      },
    }),
  );
  openSignature(container);
  assert.equal(container.querySelector("iframe"), null);
  assert.doesNotMatch(container.innerHTML, /Unverified signature/);
});

test("an unrelated template cannot opt into the mailbox signature renderer", () => {
  const { container } = show(
    payload({
      template: "custom",
      emailSignaturePreview: approvedPreview(
        "<p>Unrelated template content</p>",
      ),
    }),
  );
  assert.equal(signatureRow(container), null);
  assert.equal(container.querySelector("iframe"), null);
  assert.doesNotMatch(container.innerHTML, /Unrelated template content/);
});
