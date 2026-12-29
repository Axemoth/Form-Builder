import assert from "node:assert/strict";
import test from "node:test";

// No database connection is made: the service methods are replaced below.
process.env.DATABASE_URL ??= "postgres://localhost/auth_test";

test("authentication hides unexpected failures but preserves expected messages", async () => {
  const { authRouter } = await import("./routes/auth/route");
  const { userService } = await import("./services");
  const { AuthenticationError } = await import("@repo/services/user");
  const originalLogin = userService.loginWithCredentials;
  const originalSignup = userService.signupWithCredentials;
  const originalGoogle = userService.loginWithGoogleCode;
  const originalLog = console.error;
  const logs: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    logs.push(args);
  };
  const caller = authRouter.createCaller({ req: { headers: {}, socket: {} }, token: null });

  try {
    const sql = "Failed query: select * from users where email = secret@example.com";
    userService.loginWithCredentials = async () => {
      throw new Error(sql, {
        cause: Object.assign(new Error("connection failed"), { code: "ECONNREFUSED" }),
      });
    };
    await assert.rejects(
      caller.login({ email: "test@example.com", password: "password" }),
      (error: Error) => {
        assert.equal(error.message, "Authentication is temporarily unavailable. Please try again.");
        assert.ok(!JSON.stringify(error).includes(sql));
        return true;
      },
    );
    assert.deepEqual(logs, [["Authentication request failed unexpectedly.", "ECONNREFUSED"]]);

    userService.loginWithCredentials = async () => {
      throw new AuthenticationError("Invalid email or password.");
    };
    userService.signupWithCredentials = async () => {
      throw new AuthenticationError(
        "An account with this email already exists. Try signing in instead.",
      );
    };
    userService.loginWithGoogleCode = async () => {
      throw new AuthenticationError("Google did not provide a verified email address.");
    };
    await assert.rejects(caller.login({ email: "test@example.com", password: "password" }), {
      message: "Invalid email or password.",
    });
    await assert.rejects(
      caller.signup({ name: "Test", email: "test@example.com", password: "password" }),
      { message: "An account with this email already exists. Try signing in instead." },
    );
    await assert.rejects(caller.loginWithGoogleCode({ code: "code" }), {
      message: "Google did not provide a verified email address.",
    });
  } finally {
    userService.loginWithCredentials = originalLogin;
    userService.signupWithCredentials = originalSignup;
    userService.loginWithGoogleCode = originalGoogle;
    console.error = originalLog;
  }
});
