# Security Specification - PontoFace

## Data Invariants
1. **Employee Integrity**: Every employee must have a unique ID, a name, and a reference photo. Reference photos must be valid base64 strings (or URLs) with a maximum size to prevent resource exhaustion.
2. **TimeEntry Relational Sync**: A `TimeEntry` must reference a valid `employeeId` that exists in the `employees` collection.
3. **Temporal Integrity**: `timestamp` fields in `TimeEntry` must be set to the server's time (`request.time`) during creation and are immutable.
4. **Action-Based Updates**: Employees' `totalHours` can only be updated in increments related to new valid `TimeEntry` records.
5. **Admin Access**: Only users explicitly designated as admins in an `admins` collection can modify employee records or schedules.

## The "Dirty Dozen" Payloads (Targeting PERMISSION_DENIED)

1. **Identity Spoofing**: Attempt to create an employee record with a predefined `ownerId` that is not the current user's UID (if we used ownership).
2. **Resource Poisoning (Large ID)**: Attempt to create a document with an ID string longer than 128 characters.
3. **Resource Poisoning (Large Field)**: Attempt to save a `verificationPhoto` larger than 5MB.
4. **State Shortcutting (TimeEntries)**: Attempt to update an existing `TimeEntry` (logs should be immutable).
5. **Bypassing Server Timestamp**: Attempt to create a `TimeEntry` with a client-provided `timestamp` that differs from `request.time`.
6. **Orphaned Writes**: Attempt to create a `TimeEntry` for a non-existent `employeeId`.
7. **Privilege Escalation**: Attempt to write to the `admins` collection as a non-admin.
8. **Shadow Fields**: Attempt to create an `Employee` with an extra field `isDeveloper: true`.
9. **Type Mismatch**: Attempt to save `totalHours` as a string instead of a number.
10. **ID Injection**: Attempt to use `../` or special characters in a document ID.
11. **PII Leak**: Attempt to list all `Employee` records without being authenticated (if PII isolation is needed).
12. **Terminal State Break**: Attempt to modify a `TimeEntry` after its status is 'verified'.

## Test Runner (firestore.rules.test.ts)
*Note: This is a conceptual test runner for this environment.*
```typescript
// Tests would be implemented here using @firebase/rules-unit-testing
```
