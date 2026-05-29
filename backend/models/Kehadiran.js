const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Kehadiran = sequelize.define(
  "Kehadiran",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    rapat_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "rapat",
        key: "id",
      },
    },
    pengguna_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "pengguna",
        key: "id",
      },
    },
    waktu_scan: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    foto_selfie: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    /**
     * Metode yang digunakan untuk absensi ini.
     * NULL = data lama (sebelum fitur face recognition ditambahkan).
     */
    metode_absensi: {
      type: DataTypes.ENUM("qr", "selfie", "face_recognition"),
      allowNull: true,
      defaultValue: null,
    },
    /**
     * Nilai cosine similarity hasil face recognition (0.0 – 1.0).
     * NULL jika metode bukan face_recognition atau face-service tidak tersedia.
     */
    face_similarity: {
      type: DataTypes.FLOAT,
      allowNull: true,
      defaultValue: null,
    },
  },
  {
    tableName: "kehadiran",
    timestamps: true,
    updatedAt: false,
    indexes: [
      {
        unique: true,
        fields: ["rapat_id", "pengguna_id"],
        name: "unique_kehadiran_per_rapat",
      },
    ],
  },
);

module.exports = Kehadiran;
