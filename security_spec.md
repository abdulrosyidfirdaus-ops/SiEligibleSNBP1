# Spesifikasi Keamanan Firestore — SiEligible SNBP

## Data Invariants
1. Seluruh dokumen di bawah `/users/{userId}/...` hanya dapat dibaca, didaftar, dibuat, diubah, dan dihapus oleh pemilik sah (`request.auth != null`, `request.auth.token.email_verified == true`, `request.auth.uid == userId`).
2. Setiap ID dokumen (`configId`, `subjectId`, `studentId`, `userId`) wajib memenuhi `^[a-zA-Z0-9_\-]+$` dengan panjang maksimal 128 karakter; `configId` hanya mengizinkan `'settings'`.
3. `ownerId` pada setiap dokumen wajib sama persis dengan `request.auth.uid` saat `create` dan bersifat immutable saat `update`.
4. `createdAt` dan `updatedAt` wajib menggunakan server timestamp (`request.time`); `createdAt` bersifat immutable saat `update`.
5. `id` numerik pada `Subject` dan `Student` bersifat immutable setelah `create`.
6. Daftar `grades` pada `Student` dibatasi maksimal 200 entri dengan validasi struktur dan rentang nilai (`semester` 1–5, `score` 0–100).

## Dirty Dozen Adversarial Payloads
1. **Unauthenticated read/write**: Permintaan tanpa `request.auth` ke `/users/u1/students/1` -> `PERMISSION_DENIED`.
2. **Unverified email write**: `request.auth.uid == 'u1'` dengan `email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-tenant read/list**: `u2` membaca atau me-`list` `/users/u1/students` -> `PERMISSION_DENIED`.
4. **Cross-tenant write spoofing**: `u2` menulis ke `/users/u1/students/1` dengan `ownerId: 'u2'` -> `PERMISSION_DENIED`.
5. **OwnerId tampering on update**: `u1` memperbarui `ownerId` menjadi `'u2'` -> `PERMISSION_DENIED`.
6. **Shadow/Ghost field injection**: `u1` menyisipkan field tambahan `isAdmin: true` pada dokumen siswa -> `PERMISSION_DENIED`.
7. **ID poisoning**: `u1` membuat dokumen dengan ID > 128 karakter atau karakter ilegal (`../admin`) -> `PERMISSION_DENIED`.
8. **Client-forged timestamp**: `u1` mengirim string/Date palsu pada `createdAt` atau `updatedAt` bukan `request.time` -> `PERMISSION_DENIED`.
9. **Immutable `createdAt` / `id` mutation**: `u1` mengubah `createdAt` atau `id` saat update siswa -> `PERMISSION_DENIED`.
10. **Invalid grade score / out-of-range semester**: `u1` mengirim `grades[0].score = 150` atau `semester = 9` -> `PERMISSION_DENIED`.
11. **Unbounded array DoS**: `u1` mengirim `grades` dengan > 200 item -> `PERMISSION_DENIED`.
12. **Unapproved settings configId / invalid accreditation**: `u1` menulis ke `/users/u1/config/other` atau `accreditation: 'Z'` -> `PERMISSION_DENIED`.
