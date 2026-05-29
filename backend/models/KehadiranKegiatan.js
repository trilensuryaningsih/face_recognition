const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const KehadiranKegiatan = sequelize.define(
  "KehadiranKegiatan",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    kegiatan_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "kegiatan",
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
    },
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
    tableName: "kehadiran_kegiatan",
    timestamps: true,
    createdAt: "dibuat_pada",
    updatedAt: false,
    indexes: [
      {
        unique: true,
        fields: ["kegiatan_id", "pengguna_id"],
        name: "unique_kehadiran_per_kegiatan",
      },
    ],
  },
);

module.exports = KehadiranKegiatan;
