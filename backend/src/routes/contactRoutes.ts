// @ts-nocheck
import express from "express";
import multer from "multer";
import isAuth from "../middleware/isAuth";
import uploadConfig from "../config/upload";

import * as ContactController from "../controllers/ContactController";
import * as ImportPhoneContactsController from "../controllers/ImportPhoneContactsController";

const contactRoutes = express.Router();
const upload = multer(uploadConfig);

contactRoutes.post("/contacts/import", isAuth, ImportPhoneContactsController.store);

contactRoutes.post("/contactsImport", isAuth, ContactController.importXls);
contactRoutes.get("/contacts", isAuth, ContactController.index);
contactRoutes.get("/contacts/list", isAuth, ContactController.list);
contactRoutes.get("/contacts/:contactId", isAuth, ContactController.show);
contactRoutes.post("/contacts", isAuth, ContactController.store);
contactRoutes.put("/contacts/:contactId", isAuth, ContactController.update);
contactRoutes.patch("/contacts/:contactId/fields", isAuth, ContactController.updateFields);
contactRoutes.delete("/contacts/:contactId", isAuth, ContactController.remove);
contactRoutes.put("/contacts/toggleAcceptAudio/:contactId", isAuth, ContactController.toggleAcceptAudio);
contactRoutes.get("/contacts", isAuth, ContactController.getContactVcard);
contactRoutes.get("/contacts/profile/:number", isAuth, ContactController.getContactProfileURL);
// Atualizacao manual da foto: PUT porque grava no contato. Vem depois da rota
// de /contacts/profile/:number para nao disputar o mesmo caminho.
contactRoutes.put("/contacts/:contactId/profile-pic", isAuth, ContactController.refreshProfilePic);

contactRoutes.put("/contacts/block/:contactId", isAuth, ContactController.blockUnblock);
contactRoutes.post("/contacts/upload", isAuth, upload.array("file"), ContactController.upload);
contactRoutes.post("/contacts/:contactId/files", isAuth, upload.array("files"), ContactController.uploadContactFiles);
contactRoutes.delete("/contacts/:contactId/files", isAuth, ContactController.deleteContactFile);
contactRoutes.get("/contactTags/:contactId", isAuth, ContactController.getContactTags);
contactRoutes.put("/contacts/toggleDisableBot/:contactId", isAuth, ContactController.toggleDisableBot);
contactRoutes.put("/contact-wallet/:contactId", isAuth, ContactController.updateContactWallet);
// contactRoutes.get("/contacts/list-whatsapp", isAuth, ContactController.listWhatsapp);

export default contactRoutes;
