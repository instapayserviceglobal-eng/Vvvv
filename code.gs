/**
 * FlutterFlow Backend — James Architecture
 * Google Apps Script (code.gs)
 * Storage: dt.json in Google Drive
 *
 * Supported actions:
 *   signup, login, sync, submit_deposit,
 *   request_withdrawal,
 *   admin_get_all, admin_approve_deposit, admin_approve_withdrawal
 */

const FILE_NAME = "dtt.json";
const ADMIN_PASSWORD = "12345"; // Change this to something secure

// ──────────────────────────────────────────────
//  ENTRY POINTS
// ──────────────────────────────────────────────

function doGet(e) {
  return HtmlService.createHtmlOutput(
    "<h2 style='font-family:sans-serif'>FlutterFlow API — Active ✅</h2>"
  );
}

function doPost(e) {
  var params;
  try {
    params = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonResponse(false, null, "Invalid request body");
  }

  var action = params.action;
  var db = getDatabase();
  var result;

  try {
    switch (action) {
      case "signup":
        result = handleSignup(db, params.data);
        break;

      case "login":
        result = handleLogin(db, params.data);
        break;

      case "sync":
        result = handleSync(db, params.phone);
        break;

      case "submit_deposit":
        result = handleSubmitDeposit(db, params.phone, params.amount);
        break;

      case "request_withdrawal":
        result = handleRequestWithdrawal(db, params.phone, params.bankDetails);
        break;

      case "admin_get_all":
        result = handleAdminGetAll(db, params.password);
        break;

      case "admin_approve_deposit":
        result = handleAdminApproveDeposit(db, params.targetPhone, params.password);
        break;

      case "admin_approve_withdrawal":
        result = handleAdminApproveWithdrawal(db, params.targetPhone, params.password);
        break;

      default:
        throw new Error("Unknown action: " + action);
    }

    saveDatabase(db);
    return jsonResponse(true, result, null);

  } catch (err) {
    return jsonResponse(false, null, err.message);
  }
}

// ──────────────────────────────────────────────
//  RESPONSE HELPER
// ──────────────────────────────────────────────

function jsonResponse(success, data, error) {
  var body = success
    ? JSON.stringify({ success: true, data: data })
    : JSON.stringify({ success: false, error: error });

  return ContentService
    .createTextOutput(body)
    .setMimeType(ContentService.MimeType.JSON);
}

// ──────────────────────────────────────────────
//  AUTH HANDLERS
// ──────────────────────────────────────────────

function handleSignup(db, data) {
  if (!data.name || !data.phone || !data.password) {
    throw new Error("Name, phone, and password are required");
  }

  var phone = data.phone.trim();
  if (db.users[phone]) {
    throw new Error("An account with this phone number already exists");
  }

  var newUser = {
    name:         data.name.trim(),
    phone:        phone,
    password:     data.password,
    tier:         1,
    referrals:    0,
    status:       "inactive",  // inactive | pending_approval | active
    referredBy:   data.referredBy ? data.referredBy.trim() : null,
    withdrawalDetails: null,
    createdAt:    new Date().toISOString()
  };

  db.users[phone] = newUser;
  db.logs.push({ type: "signup", phone: phone, date: new Date().toISOString() });

  // Return safe copy (no password)
  return safeUser(newUser);
}

function handleLogin(db, data) {
  var phone = (data.phone || "").trim();
  var user = db.users[phone];
  if (!user || user.password !== data.password) {
    throw new Error("Invalid phone number or password");
  }
  return safeUser(user);
}

function handleSync(db, phone) {
  var user = db.users[phone];
  if (!user) throw new Error("User not found");
  return safeUser(user);
}

// ──────────────────────────────────────────────
//  DEPOSIT HANDLER
// ──────────────────────────────────────────────

function handleSubmitDeposit(db, phone, amount) {
  var user = db.users[phone];
  if (!user) throw new Error("User not found");

  if (user.status === "active") {
    throw new Error("Your tier is already active. Focus on referrals!");
  }
  if (user.status === "pending_approval") {
    throw new Error("Your payment is already pending admin approval");
  }

  user.status = "pending_approval";
  db.logs.push({
    type:   "deposit_submitted",
    phone:  phone,
    amount: amount,
    tier:   user.tier,
    date:   new Date().toISOString()
  });

  return safeUser(user);
}

// ──────────────────────────────────────────────
//  WITHDRAWAL HANDLER
// ──────────────────────────────────────────────

function handleRequestWithdrawal(db, phone, bankDetails) {
  var user = db.users[phone];
  if (!user) throw new Error("User not found");

  if (user.status !== "active") {
    throw new Error("Your tier must be active before requesting a withdrawal");
  }
  if (user.referrals < 9) {
    throw new Error("You need 9 referrals to unlock withdrawal. You have " + user.referrals);
  }
  if (!bankDetails || !bankDetails.bankName || !bankDetails.acctNum || !bankDetails.acctName) {
    throw new Error("Bank name, account number, and account name are required");
  }

  user.status = "withdrawal_requested";
  user.withdrawalDetails = {
    bankName:  bankDetails.bankName,
    acctNum:   bankDetails.acctNum,
    acctName:  bankDetails.acctName,
    requestedAt: new Date().toISOString()
  };

  var tierPayout = 4200 * Math.pow(2, user.tier - 1);

  db.logs.push({
    type:    "withdrawal_requested",
    phone:   phone,
    amount:  tierPayout,
    tier:    user.tier,
    bank:    bankDetails.bankName + " · " + bankDetails.acctNum,
    date:    new Date().toISOString()
  });

  return safeUser(user);
}

// ──────────────────────────────────────────────
//  ADMIN HANDLERS
// ──────────────────────────────────────────────

function handleAdminGetAll(db, password) {
  validateAdmin(password);
  // Return full db for admin (admin sees everything)
  return db;
}

function handleAdminApproveDeposit(db, targetPhone, password) {
  validateAdmin(password);

  var user = db.users[targetPhone];
  if (!user) throw new Error("User not found: " + targetPhone);
  if (user.status !== "pending_approval") {
    throw new Error("User is not pending approval (status: " + user.status + ")");
  }

  user.status = "active";

  // Credit referrer if exists
  if (user.referredBy && db.users[user.referredBy]) {
    db.users[user.referredBy].referrals += 1;
    db.logs.push({
      type:       "referral_credited",
      phone:      user.referredBy,
      fromPhone:  targetPhone,
      date:       new Date().toISOString()
    });
  }

  db.logs.push({
    type:  "deposit_approved",
    phone: targetPhone,
    tier:  user.tier,
    date:  new Date().toISOString()
  });

  return { message: "Deposit approved. User is now active." };
}

function handleAdminApproveWithdrawal(db, targetPhone, password) {
  validateAdmin(password);

  var user = db.users[targetPhone];
  if (!user) throw new Error("User not found: " + targetPhone);

  if (user.referrals < 9 && user.status !== "withdrawal_requested") {
    throw new Error("User does not qualify for withdrawal");
  }

  var prevTier = user.tier;

  // Advance to next tier (cap at 10)
  user.tier = Math.min(user.tier + 1, 10);
  user.referrals = 0;
  user.status = "inactive";  // Must re-deposit for new tier
  user.withdrawalDetails = null;

  db.logs.push({
    type:      "withdrawal_approved",
    phone:     targetPhone,
    prevTier:  prevTier,
    newTier:   user.tier,
    date:      new Date().toISOString()
  });

  return { message: "Withdrawal approved. User moved to Tier " + user.tier + "." };
}

// ──────────────────────────────────────────────
//  UTILITIES
// ──────────────────────────────────────────────

function validateAdmin(password) {
  if (password !== ADMIN_PASSWORD) {
    throw new Error("Unauthorized: Incorrect admin password");
  }
}

function safeUser(user) {
  // Never return password to frontend
  return {
    name:              user.name,
    phone:             user.phone,
    tier:              user.tier,
    referrals:         user.referrals,
    status:            user.status,
    referredBy:        user.referredBy,
    withdrawalDetails: user.withdrawalDetails || null,
    createdAt:         user.createdAt
  };
}

// ──────────────────────────────────────────────
//  DATABASE (Google Drive)
// ──────────────────────────────────────────────

function getDatabase() {
  var files = DriveApp.getFilesByName(FILE_NAME);

  if (!files.hasNext()) {
    // First run — initialise empty database
    var initialDb = {
      users:    {},
      logs:     [],
      settings: { adminPass: ADMIN_PASSWORD, createdAt: new Date().toISOString() }
    };
    DriveApp.createFile(FILE_NAME, JSON.stringify(initialDb));
    return initialDb;
  }

  var file = files.next();
  try {
    return JSON.parse(file.getBlob().getDataAsString());
  } catch (e) {
    throw new Error("Database corrupted. Contact admin.");
  }
}

function saveDatabase(db) {
  var files = DriveApp.getFilesByName(FILE_NAME);
  if (!files.hasNext()) throw new Error("Database file not found on Drive");
  var file = files.next();
  file.setContent(JSON.stringify(db));
}
