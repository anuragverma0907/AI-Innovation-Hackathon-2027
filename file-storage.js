const MAX_SINGLE_ROW_FILE_BYTES = 4 * 1024 * 1024;
const FILE_CHUNK_BYTES = 3 * 1024 * 1024;

export async function storeRegistrationFile(connection, { registrationId, originalName, mimeType, fileData }) {
  const data = Buffer.isBuffer(fileData) ? fileData : Buffer.from(fileData);
  await connection.execute("DELETE FROM registration_files WHERE registrationId=?", [registrationId]);
  await connection.execute("DELETE FROM registration_file_chunks WHERE registrationId=?", [registrationId]);

  if (data.length <= MAX_SINGLE_ROW_FILE_BYTES) {
    await connection.execute(
      `INSERT INTO registration_files (registrationId, originalName, mimeType, fileData)
       VALUES (?, ?, ?, ?)`,
      [registrationId, originalName, mimeType || null, data]
    );
    return;
  }

  for (let offset = 0, chunkIndex = 0; offset < data.length; offset += FILE_CHUNK_BYTES, chunkIndex += 1) {
    await connection.execute(
      `INSERT INTO registration_file_chunks (registrationId, chunkIndex, fileData)
       VALUES (?, ?, ?)`,
      [registrationId, chunkIndex, data.subarray(offset, Math.min(offset + FILE_CHUNK_BYTES, data.length))]
    );
  }
}

export async function readRegistrationFile(pool, registrationId, fallbackName = "presentation", fallbackMime = null) {
  const [chunks] = await pool.execute(
    "SELECT fileData FROM registration_file_chunks WHERE registrationId=? ORDER BY chunkIndex",
    [registrationId]
  );
  if (chunks.length) {
    return {
      originalName: fallbackName,
      mimeType: fallbackMime,
      fileData: Buffer.concat(chunks.map(chunk => Buffer.from(chunk.fileData)))
    };
  }

  const [[legacyFile]] = await pool.execute(
    "SELECT originalName, mimeType, fileData FROM registration_files WHERE registrationId=? LIMIT 1",
    [registrationId]
  );
  return legacyFile || null;
}

export async function deleteRegistrationFileBackup(connection, registrationId) {
  await connection.execute("DELETE FROM registration_files WHERE registrationId=?", [registrationId]);
  await connection.execute("DELETE FROM registration_file_chunks WHERE registrationId=?", [registrationId]);
}
