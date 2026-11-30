import { describe, it as test } from "node:test";
import { strict as assert } from "node:assert";
import { emailLinkDestination } from "./entry-routing";

describe("public entry email-link routing", () => {
  test("invitations retain the one-use link parameters", () => {
    assert.equal(emailLinkDestination("?code=sample&type=invite", ""), "/accept-invite?code=sample&type=invite#");
    assert.equal(emailLinkDestination("", "#type=signup&access_token=sample"), "/accept-invite#type=signup&access_token=sample");
  });
  test("password recovery retains the original link", () => {
    assert.equal(emailLinkDestination("?code=sample", "#type=recovery"), "/reset-password?code=sample#type=recovery");
  });
  test("email sign-in keeps the existing callback destination", () => {
    assert.equal(emailLinkDestination("?type=magiclink&code=sample", ""), "/auth/callback?type=magiclink&code=sample#");
  });
  test("normal homepage visits have no email-link redirect", () => {
    assert.equal(emailLinkDestination("", ""), null);
    assert.equal(emailLinkDestination("?source=google", "#journey"), null);
  });
});