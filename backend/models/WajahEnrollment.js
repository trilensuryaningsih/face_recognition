const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * WajahEnrollment — pemetaan class_name (dari model face recognition)
 * ke pengguna_id (di database).
 *
 * Contoh: class_name "abrar" → pengguna_id 42 (Abrar Fatih)
 *
 * Admin mendaftarkan mapping ini melalui UI /admin/face-enrollment.
 * Satu pengguna hanya boleh punya satu enrollment (UNIQUE pengguna_id).
 * Satu class_name hanya boleh dipetakan ke satu pengguna (UNIQUE class_name).
 */
const WajahEnrollment = sequelize.define('WajahEnrollment', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    pengguna_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
        references: {
            model: 'pengguna',
            key: 'id'
        }
    },
    /**
     * Nama kelas dari label_map.json model, contoh: "abrar", "adin", "adinda najwa".
     * Harus sama persis (case-sensitive, lowercase) dengan yang ada di label_map.
     */
    class_name: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true
    },
    terdaftar_pada: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
    },
    /**
     * ID pengguna (admin) yang mendaftarkan enrollment ini.
     */
    didaftarkan_oleh: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'pengguna',
            key: 'id'
        }
    },
    catatan: {
        type: DataTypes.STRING(255),
        allowNull: true
    },
    aktif: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    }
}, {
    tableName: 'wajah_enrollment',
    timestamps: false,
    indexes: [
        {
            unique: true,
            fields: ['pengguna_id'],
            name: 'unique_pengguna_enrollment'
        },
        {
            unique: true,
            fields: ['class_name'],
            name: 'unique_class_name_enrollment'
        },
        {
            fields: ['aktif'],
            name: 'idx_wajah_enrollment_aktif'
        }
    ]
});

module.exports = WajahEnrollment;
