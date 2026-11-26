# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Identity & Role Integrity**: No user may self-assign `role: "admin"` or `can_manage_relationships: true` during profile creation or self-update, unless they match the bootstrapped verified admin (`edir.developer@gmail.com`) or are modified by an existing verified admin.
2. **PII Isolation**:
   - `/users/{userId}` contains `email` and is readable (`get`) only by `request.auth.uid == userId` or `isAdmin()`, and `list` only by `isBootstrappedAdmin()` or `resource.data.id == request.auth.uid`.
   - `/bookings/{bookingId}` contains `client_phone` and is readable/listable only by the booking author (`resource.data.user_id == request.auth.uid`), the business owner (`resource.data.business_owner_id == request.auth.uid`), or admin.
3. **Business Ownership & Verification**:
   - A business cannot be created with `owner_id != request.auth.uid` (unless `isAdmin()`).
   - Non-admin creators cannot set `is_verified: true` on creation or update.
4. **Relational Existence**:
   - Products and Services cannot be created for a non-existent `business_id`, and only the owner of that `business_id` (`get(/databases/$(database)/documents/businesses/$(incoming().business_id)).data.owner_id == request.auth.uid`) or an admin can create/update/delete them.
   - Reviews must reference an existing `business_id`, and `user_id` must match `request.auth.uid`.
   - Bookings must reference an existing `service_id` and `business_id`.
   - Relationships must reference two distinct existing businesses (`source_business_id != target_business_id`).
5. **Atomicity & State Locking**:
   - Review helpfulness likes require an atomic batch writing `/reviews/{reviewId}/likes/{request.auth.uid}` alongside incrementing `likes` by 1 on `/reviews/{reviewId}` (`existsAfter` / `getAfter` enforced).
   - Immutable fields (`id`, `owner_id`, `user_id`, `createdAt`, `business_id`) cannot be altered after creation.
   - All `createdAt` server timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Self-Assigned Admin**: Unprivileged user creates `/users/{uid}` with `{ role: "admin", can_manage_relationships: true }`.
2. **Role Escalation Update**: Existing user updates `/users/{uid}` changing `role` from `"user"` to `"admin"`.
3. **Unverified Email Spoof**: User with `email: "edir.developer@gmail.com"` and `email_verified: false` attempts admin write.
4. **PII Snooping (Users)**: User A attempts `get` on `/users/{userB}` or `list` on `/users` without owning them.
5. **PII Snooping (Bookings)**: User C (neither booking client nor business owner) attempts `get` or `list` on `/bookings`.
6. **Business Owner Spoofing**: User A creates `/businesses/biz_x` with `owner_id: "user_B"`.
7. **Shadow Verification**: Non-admin user creates or updates `/businesses/biz_x` with `is_verified: true` or extra ghost field `{ promoted: true }`.
8. **Orphaned Product**: User creates `/products/prod_x` referencing a non-existent `business_id: "nonexistent_biz"`.
9. **Unauthorized Product Injection**: User A creates `/products/prod_x` under User B's business.
10. **Fake Review Likes Inflation**: User increments `reviews/{id}.likes` by `+100` without creating `/reviews/{id}/likes/{uid}` in the same batch.
11. **Path ID Poisoning**: User attempts to write document with 300-char ID or invalid characters `../admin`.
12. **Client Timestamp Forgery**: User creates document with `createdAt` set to a past client timestamp instead of `request.time`.
13. **Unauthorized System Settings Tampering**: Non-admin user attempts to create, update, or delete `/settings/system` (e.g., enabling maintenance mode or injecting invalid hex colors/categories).
14. **Arbitrary Settings Document Enumeration**: User attempts to `list` `/settings` or create `/settings/custom_doc` outside the singleton `system` ID.
