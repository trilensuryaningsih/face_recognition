const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const KehadiranPiket = sequelize.define(
  "KehadiranPiket",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    jadwal_piket_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "jadwal_piket",
        key: "id",
      },
    },
    tanggal: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
    waktu_scan: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    /**
     * Path relatif foto selfie (dari uploads/).
     * NULL jika absensi dilakukan via QR tanpa selfie.
     */
    foto_selfie: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    /**
     * Metode absensi. NULL = data lama.
     */
    metode_absensi: {
      type: DataTypes.ENUM("qr", "selfie", "face_recognition"),
      allowNull: true,
      defaultValue: null,
    },
    /**
     * Cosine similarity face recognition. NULL jika bukan face_recognition.
     */
    face_similarity: {
      type: DataTypes.FLOAT,
      allowNull: true,
      defaultValue: null,
    },
  },
  {
    tableName: "kehadiran_piket",
    timestamps: true,
    createdAt: "dibuat_pada",
    updatedAt: false,
    indexes: [
      {
        unique: true,
        fields: ["jadwal_piket_id", "tanggal"],
        name: "unique_kehadiran_piket",
      },
    ],
  },
);

module.exports = KehadiranPiket;
