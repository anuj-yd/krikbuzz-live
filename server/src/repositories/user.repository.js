export function createUserRepository(UserModel) {
  return {
    create(fields) {
      return UserModel.create({
        name: fields.name,
        email: fields.email,
        passwordHash: fields.passwordHash,
        role: fields.role,
      });
    },

    findByEmailWithPassword(email) {
      return UserModel.findOne({ email }).select('+passwordHash').exec();
    },

    findById(id) {
      return UserModel.findById(id).exec();
    },

    findByEmail(email) {
      return UserModel.findOne({ email }).exec();
    },

    updateAdminCredentials(id, { name, passwordHash }) {
      return UserModel.findOneAndUpdate(
        { _id: id, role: 'admin' },
        { $set: { name, passwordHash } },
        { returnDocument: 'after', runValidators: true },
      ).exec();
    },
  };
}
