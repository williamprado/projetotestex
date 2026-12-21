import { QueryInterface, DataTypes } from "sequelize";

// Ordem pessoal do menu lateral: cada usuário pode arrastar os itens do menu
// (exceto os fixos, como Conversas) e a ordem fica salva por usuário.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("user_sidebar_menu_orders", {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      company_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      menu_order: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false
      }
    });

    await queryInterface.addIndex("user_sidebar_menu_orders", ["user_id"], {
      unique: true,
      name: "user_sidebar_menu_orders_user_unique"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("user_sidebar_menu_orders");
  }
};
